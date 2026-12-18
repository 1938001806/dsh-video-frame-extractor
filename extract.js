import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

let ffmpegPath = process.env.DSH_VIDEO_FRAME_FFMPEG || '';
if (!ffmpegPath) {
  try {
    ffmpegPath = require(`ffmpeg-static-electron-v5-${process.platform}-${process.arch}`).path;
  } catch {
    ffmpegPath = 'ffmpeg';
  }
}

let ffprobePath = process.env.DSH_VIDEO_FRAME_FFPROBE || '';
if (!ffprobePath) {
  try {
    ffprobePath = require('@ffprobe-installer/ffprobe').path;
  } catch {
    ffprobePath = 'ffprobe';
  }
}

export const MAX_FPS = 1000;
export const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v', '.ts', '.mts', '.m2ts',
  '.wmv', '.flv', '.mpg', '.mpeg', '.3gp', '.vob', '.ogv',
]);

const ACTIVE_STATUSES = new Set(['scanning', 'probing', 'extracting', 'cancelling']);

export class ExtractorError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'ExtractorError';
    this.status = status;
  }
}

function abortError() {
  const error = new Error('任务已取消');
  error.name = 'AbortError';
  return error;
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

function isAbort(error) {
  return error instanceof Error && error.name === 'AbortError';
}

function cleanPath(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ExtractorError(`请${label}`);
  }
  let text = value.trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

function normalizeFrameRate(value) {
  const rate = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new ExtractorError('帧率必须大于 0');
  }
  if (rate > MAX_FPS) {
    throw new ExtractorError(`帧率不能超过 ${MAX_FPS} 张/秒`);
  }
  return rate;
}

export function resolveParameters(params, workspaceRoot) {
  if (!params || typeof params !== 'object') {
    throw new ExtractorError('请求参数无效');
  }
  const inputText = cleanPath(params.inputDir, '选择视频文件夹');
  const outputText = cleanPath(params.outputDir, '选择输出文件夹');
  const frameRate = normalizeFrameRate(params.frameRate);
  return {
    inputDir: path.resolve(workspaceRoot, inputText),
    outputDir: path.resolve(workspaceRoot, outputText),
    frameRate,
  };
}

export function publicPreview(plan, params) {
  return {
    inputDir: params.inputDir,
    outputDir: params.outputDir,
    frameRate: params.frameRate,
    videosFound: plan.videosFound,
    videosValid: plan.valid.length,
    videosFailed: plan.failures.length,
    estimatedFrames: plan.estimatedFrames,
    failures: plan.failures,
    notes: plan.notes,
    warnings: plan.warnings,
  };
}

export function snapshotJob(job) {
  if (!job) return null;
  return JSON.parse(JSON.stringify(job));
}

export function isActiveJob(job) {
  return Boolean(job && ACTIVE_STATUSES.has(job.status));
}

async function statIfExists(target) {
  try {
    return await fs.stat(target);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function validateInput(inputDir) {
  const stat = await statIfExists(inputDir);
  if (!stat) throw new ExtractorError(`视频文件夹不存在：${inputDir}`);
  if (!stat.isDirectory()) throw new ExtractorError(`视频文件夹不是目录：${inputDir}`);
}

async function validateOutputForPreview(outputDir) {
  const stat = await statIfExists(outputDir);
  if (stat && !stat.isDirectory()) {
    throw new ExtractorError(`输出路径不是文件夹：${outputDir}`);
  }
}

function decimal(value) {
  return Number(value.toFixed(12)).toString();
}

function parseFraction(value) {
  if (typeof value !== 'string' || !value.includes('/')) return 0;
  const [a, b] = value.split('/');
  const numerator = Number(a);
  const denominator = Number(b);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return 0;
  return numerator / denominator;
}

function estimateFrames(metadata, frameRate) {
  const duration = metadata.durationSec;
  const sourceFps = metadata.sourceFps;
  if (!(duration > 0)) return 1;
  if (sourceFps > 0) {
    const sourceFrames = metadata.nbFrames && metadata.nbFrames > 0
      ? metadata.nbFrames
      : Math.max(1, Math.ceil(duration * sourceFps - 1e-6));
    if (frameRate >= sourceFps - 1e-9) return Math.max(1, Math.round(sourceFrames));
    return Math.max(1, Math.min(Math.ceil(duration * frameRate - 1e-9), sourceFrames));
  }
  return Math.max(1, Math.ceil(duration * frameRate - 1e-9));
}

async function scanVideoFiles(root) {
  const files = [];
  const warnings = [];

  async function walk(directory) {
    let entries;
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch (error) {
      warnings.push({
        relativePath: path.relative(root, directory) || '.',
        message: `无法读取文件夹：${messageOf(error)}`,
      });
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(absolute);
      } else if (entry.isFile() && VIDEO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        files.push({
          absolutePath: absolute,
          relativePath: path.relative(root, absolute),
        });
      }
    }
  }

  await walk(root);
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true, sensitivity: 'base' }));
  return { files, warnings };
}

function capture(exe, args, { signal, timeoutMs = 30_000, maxBytes = 4 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn(value);
    };
    const onAbort = () => {
      child.kill();
      finish(reject, abortError());
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout.on('data', (chunk) => {
      if (Buffer.byteLength(stdout) + chunk.length > maxBytes) {
        child.kill();
        finish(reject, new Error('读取视频信息失败：输出内容过大'));
        return;
      }
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-16_000);
    });
    child.on('error', (error) => finish(reject, new Error(`无法启动视频检查工具：${error.message}`)));
    child.on('close', (code) => {
      if (timedOut) {
        finish(reject, new Error('读取视频信息超时'));
      } else if (signal?.aborted) {
        finish(reject, abortError());
      } else if (code !== 0) {
        finish(reject, new Error(stderr.trim() || `视频检查工具退出码 ${code}`));
      } else {
        finish(resolve, stdout);
      }
    });
  });
}

export async function probeVideo(filePath, { signal } = {}) {
  let stdout;
  try {
    stdout = await capture(ffprobePath, [
      '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath,
    ], { signal });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new Error(`无法读取视频信息：${messageOf(error)}`);
  }

  let info;
  try {
    info = JSON.parse(stdout);
  } catch {
    throw new Error('无法读取视频信息：返回内容不是有效 JSON');
  }
  const streams = Array.isArray(info.streams) ? info.streams : [];
  const videoStreams = streams.filter((stream) => stream.codec_type === 'video');
  const stream = videoStreams.find((item) => Number(item.disposition?.attached_pic ?? 0) !== 1) || videoStreams[0];
  if (!stream) throw new Error('文件里没有视频画面');

  const duration = Number(info.format?.duration ?? stream.duration);
  const avgFps = parseFraction(stream.avg_frame_rate);
  const rawFps = parseFraction(stream.r_frame_rate);
  const sourceFps = avgFps > 0 ? avgFps : rawFps > 0 ? rawFps : 0;
  const frameCount = Number(stream.nb_frames);
  return {
    durationSec: Number.isFinite(duration) && duration > 0 ? duration : 0,
    sourceFps,
    nbFrames: Number.isFinite(frameCount) && frameCount > 0 ? frameCount : undefined,
    width: Number(stream.width) || 0,
    height: Number(stream.height) || 0,
    streamIndex: Number(stream.index),
    codec: typeof stream.codec_name === 'string' ? stream.codec_name : '',
  };
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

export async function createPlan(params, { signal, onProbeProgress } = {}) {
  await validateInput(params.inputDir);
  await validateOutputForPreview(params.outputDir);
  if (signal?.aborted) throw abortError();
  const { files, warnings } = await scanVideoFiles(params.inputDir);
  let probed = 0;
  const results = await mapLimit(files, 4, async (file) => {
    try {
      if (signal?.aborted) throw abortError();
      const metadata = await probeVideo(file.absolutePath, { signal });
      return { ...file, ...metadata, valid: true };
    } catch (error) {
      if (isAbort(error)) throw error;
      return { ...file, valid: false, error: messageOf(error) };
    } finally {
      probed += 1;
      if (onProbeProgress) onProbeProgress(probed, files.length);
    }
  });
  const failures = [];
  const valid = [];
  const notes = [];
  for (const result of results) {
    if (!result.valid) {
      failures.push({ relativePath: result.relativePath, message: result.error });
      continue;
    }
    const estimatedFrames = estimateFrames(result, params.frameRate);
    valid.push({ ...result, estimatedFrames });
    if (result.sourceFps > 0 && params.frameRate > result.sourceFps + 1e-9) {
      notes.push({
        relativePath: result.relativePath,
        message: `目标帧率高于源视频帧率（约 ${result.sourceFps.toFixed(3)}），只取实际存在的帧，不补重复帧。`,
      });
    }
  }
  return {
    videosFound: files.length,
    valid,
    failures,
    notes,
    warnings,
    estimatedFrames: valid.reduce((sum, item) => sum + item.estimatedFrames, 0),
  };
}

function safeSegment(value) {
  let text = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').trim();
  if (!text) text = 'video';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(text)) text = `${text}_`;
  return text;
}

function pathKey(relativePath) {
  return relativePath.split(path.sep).join('/').toLowerCase();
}

function planVideoDestinations(valid) {
  const folderCounts = new Map();
  for (const item of valid) {
    const key = pathKey(path.dirname(item.relativePath));
    folderCounts.set(key, (folderCounts.get(key) ?? 0) + 1);
  }

  const destinations = new Map();
  for (const item of valid) {
    const directory = path.dirname(item.relativePath);
    const sharedFolder = folderCounts.get(pathKey(directory)) > 1;
    destinations.set(item.relativePath, {
      relativeDirectory: directory === '.' ? '' : directory,
      filePrefix: sharedFolder ? `${safeSegment(path.basename(item.relativePath))}__` : '',
    });
  }
  return destinations;
}

function localTimestamp(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export async function createRunDirectory(outputRoot, now = new Date()) {
  await fs.mkdir(outputRoot, { recursive: true });
  const base = localTimestamp(now);
  for (let suffix = 1; suffix <= 10_000; suffix += 1) {
    const name = suffix === 1 ? base : `${base}_${suffix}`;
    const candidate = path.join(outputRoot, name);
    try {
      await fs.mkdir(candidate);
      return { runDir: candidate, runDirectoryName: name };
    } catch (error) {
      if (error && typeof error === 'object' && error.code === 'EEXIST') continue;
      throw error;
    }
  }
  throw new Error('无法创建新的输出目录');
}

export function frameTimeLabel(seconds) {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${pad(hours)}-${pad(minutes)}-${pad(secs)}.${pad(ms, 3)}`;
}

export function extractFrames({
  filePath,
  streamIndex,
  frameRate,
  stagingDir,
  filePrefix = '',
  signal,
  onProgress,
}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }

    fs.mkdir(stagingDir, { recursive: true }).then(() => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      const rate = decimal(frameRate);
      const filter = `setpts=PTS-STARTPTS,select='isnan(prev_selected_t)+gt(floor(t*${rate}+0.001),floor(prev_selected_t*${rate}+0.001))',showinfo=checksum=0`;
      const args = [
        '-hide_banner', '-nostdin', '-loglevel', 'info', '-y',
        '-i', filePath,
        '-map', `0:${streamIndex}`,
        '-filter_threads', '1',
        '-vf', filter,
        '-vsync', 'vfr',
        '-c:v', 'mjpeg', '-q:v', '2',
        '-an', '-sn', '-dn', '-map_metadata', '-1',
        '-progress', 'pipe:1', '-nostats',
        '-start_number', '1',
        path.join(stagingDir, '%06d.jpg'),
      ];

      const child = spawn(ffmpegPath, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let settled = false;
      let stdoutBuffer = '';
      let stderrBuffer = '';
      let stderrTail = '';
      let aborted = false;
      const times = [];
      let lastProgress = -1;
      let forceTimer = null;

      const cleanup = () => {
        clearTimeout(forceTimer);
        signal?.removeEventListener('abort', onAbort);
      };
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn(value);
      };
      const onAbort = () => {
        aborted = true;
        child.kill();
        forceTimer = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
        }, 2500);
        if (typeof forceTimer.unref === 'function') forceTimer.unref();
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      child.stdout.on('data', (chunk) => {
        stdoutBuffer += chunk.toString('utf8');
        for (;;) {
          const newline = stdoutBuffer.indexOf('\n');
          if (newline === -1) break;
          const line = stdoutBuffer.slice(0, newline).replace(/\r$/, '');
          stdoutBuffer = stdoutBuffer.slice(newline + 1);
          const match = /^frame=\s*(\d+)$/.exec(line);
          if (match) {
            const count = Number(match[1]);
            if (count !== lastProgress) {
              lastProgress = count;
              if (onProgress) onProgress(count);
            }
          }
        }
      });
      child.stderr.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        stderrTail = (stderrTail + text).slice(-12_000);
        stderrBuffer += text;
        for (;;) {
          const newline = stderrBuffer.indexOf('\n');
          if (newline === -1) break;
          const line = stderrBuffer.slice(0, newline).replace(/\r$/, '');
          stderrBuffer = stderrBuffer.slice(newline + 1);
          const match = /\[Parsed_showinfo[^\]]*\]\s+n:\s*(\d+)\s+pts:\s*[^\s]+\s+pts_time:\s*([-+0-9.eE]+)/.exec(line);
          if (match) {
            const index = Number(match[1]);
            const value = Number(match[2]);
            if (Number.isFinite(value) && index >= 0) times[index] = value;
          }
        }
      });
      child.on('error', (error) => {
        finish(reject, new Error(`无法启动 ffmpeg：${error.message}`));
      });
      child.on('close', (code) => {
        if (aborted || signal?.aborted) {
          finish(reject, abortError());
          return;
        }
        if (code !== 0) {
          const useful = stderrTail
            .split(/\r?\n/)
            .filter((line) => line.trim() && !line.includes('Parsed_showinfo'))
            .slice(-8)
            .join('\n');
          finish(reject, new Error(useful || `ffmpeg 退出码 ${code}`));
          return;
        }
        void finalize();
      });

      async function finalize() {
        try {
          let entries;
          try {
            entries = await fs.readdir(stagingDir, { withFileTypes: true });
          } catch (error) {
            throw new Error(`无法读取抽帧结果：${messageOf(error)}`);
          }
          const names = entries
            .filter((entry) => entry.isFile() && /^\d+\.jpg$/.test(entry.name))
            .map((entry) => entry.name)
            .sort((a, b) => Number(a.slice(0, -4)) - Number(b.slice(0, -4)));
          if (names.length === 0) throw new Error('ffmpeg 没有产出图片');
          for (let index = 0; index < names.length; index += 1) {
            if (!Number.isFinite(times[index])) {
              throw new Error('无法读取所选帧的实际时间点');
            }
          }
          for (let index = 0; index < names.length; index += 1) {
            const from = path.join(stagingDir, names[index]);
            const to = path.join(stagingDir, `${filePrefix}${String(index + 1).padStart(6, '0')}_t${frameTimeLabel(times[index])}.jpg`);
            await fs.rename(from, to);
          }
          finish(resolve, { frameCount: names.length });
        } catch (error) {
          finish(reject, error);
        }
      }
    }).catch((error) => reject(error));
  });
}

export class ExtractionManager {
  #job = null;
  #controller = null;
  #done = null;
  #workspaceRoot;
  #now;

  constructor({ workspaceRoot, now = () => new Date() }) {
    this.#workspaceRoot = workspaceRoot;
    this.#now = now;
  }

  snapshot() {
    return { job: snapshotJob(this.#job) };
  }

  async preview(rawParams) {
    const params = resolveParameters(rawParams, this.#workspaceRoot);
    const plan = await createPlan(params);
    return publicPreview(plan, params);
  }

  async start(rawParams) {
    if (isActiveJob(this.#job)) {
      throw new ExtractorError('已有一个抽帧任务正在运行，请等待完成或先取消', 409);
    }
    const params = resolveParameters(rawParams, this.#workspaceRoot);
    await validateInput(params.inputDir);
    await validateOutputForPreview(params.outputDir);
    if (isActiveJob(this.#job)) {
      throw new ExtractorError('已有一个抽帧任务正在运行，请等待完成或先取消', 409);
    }

    const startedAt = this.#now().toISOString();
    const job = {
      id: randomUUID(),
      status: 'scanning',
      startedAt,
      finishedAt: null,
      inputDir: params.inputDir,
      outputDir: params.outputDir,
      frameRate: params.frameRate,
      runDir: null,
      runDirectoryName: null,
      phaseMessage: '',
      videosFound: 0,
      videosValid: 0,
      videosSucceeded: 0,
      videosFailed: 0,
      completedFrames: 0,
      framesWritten: 0,
      estimatedFrames: 0,
      probeDone: 0,
      probeTotal: 0,
      currentVideo: null,
      failures: [],
      notes: [],
      warnings: [],
      error: '',
      cancelling: false,
    };
    const controller = new AbortController();
    this.#controller = controller;
    this.#job = job;
    this.#done = this.#run(job, params, controller.signal).catch((error) => {
      if (job.status !== 'cancelled') {
        job.status = 'failed';
        job.error = messageOf(error);
        job.finishedAt = this.#now().toISOString();
      }
    });
    return this.snapshot();
  }

  cancel(jobId) {
    if (!isActiveJob(this.#job)) {
      throw new ExtractorError('当前没有正在运行的抽帧任务', 409);
    }
    if (jobId && jobId !== this.#job.id) {
      throw new ExtractorError('任务已变化，请刷新后重试', 409);
    }
    if (!this.#job.cancelling) {
      this.#job.cancelling = true;
      this.#job.status = 'cancelling';
      this.#controller?.abort();
    }
    return this.snapshot();
  }

  async dispose() {
    if (isActiveJob(this.#job)) this.#controller?.abort();
    try {
      await this.#done;
    } catch {
      // The job records its own terminal state.
    }
  }

  async #run(job, params, signal) {
    const markFailed = (message) => {
      job.status = 'failed';
      job.error = message;
      job.finishedAt = this.#now().toISOString();
      job.currentVideo = null;
    };

    if (signal.aborted) {
      job.status = 'cancelled';
      job.cancelling = false;
      job.finishedAt = this.#now().toISOString();
      return;
    }

    try {
      job.status = 'scanning';
      job.phaseMessage = '正在扫描视频文件夹';
      const scanned = await scanVideoFiles(params.inputDir);
      job.videosFound = scanned.files.length;
      job.warnings = scanned.warnings;
      if (scanned.files.length === 0) {
        markFailed('没有找到支持的视频文件');
        return;
      }

      job.status = 'probing';
      job.phaseMessage = '正在检查视频';
      job.probeTotal = scanned.files.length;
      job.probeDone = 0;
      let probed = 0;
      const results = await mapLimit(scanned.files, 4, async (file) => {
        try {
          if (signal.aborted) throw abortError();
          const metadata = await probeVideo(file.absolutePath, { signal });
          return { ...file, ...metadata, valid: true };
        } catch (error) {
          if (isAbort(error)) throw error;
          return { ...file, valid: false, error: messageOf(error) };
        } finally {
          probed += 1;
          job.probeDone = probed;
          job.phaseMessage = `正在检查视频 ${probed} / ${scanned.files.length}`;
        }
      });

      const valid = [];
      for (const result of results) {
        if (!result.valid) {
          job.failures.push({ relativePath: result.relativePath, message: result.error });
          continue;
        }
        const estimatedFrames = estimateFrames(result, params.frameRate);
        valid.push({ ...result, estimatedFrames });
      }
      job.videosFailed = job.failures.length;
      job.videosValid = valid.length;
      job.estimatedFrames = valid.reduce((sum, item) => sum + item.estimatedFrames, 0);
      job.notes = valid
        .filter((item) => item.sourceFps > 0 && params.frameRate > item.sourceFps + 1e-9)
        .map((item) => ({
          relativePath: item.relativePath,
          message: `目标帧率高于源视频帧率（约 ${item.sourceFps.toFixed(3)}），只取实际存在的帧，不补重复帧。`,
        }));
      if (valid.length === 0) {
        markFailed('所有视频都无法读取');
        return;
      }

      const outputStat = await statIfExists(params.outputDir);
      if (outputStat && !outputStat.isDirectory()) {
        markFailed(`输出路径不是文件夹：${params.outputDir}`);
        return;
      }
      await fs.mkdir(params.outputDir, { recursive: true });
      const { runDir, runDirectoryName } = await createRunDirectory(params.outputDir, this.#now());
      job.runDir = runDir;
      job.runDirectoryName = runDirectoryName;

      const destinations = planVideoDestinations(valid);
      const stagingRoot = path.join(runDir, `.video-frame-extractor-${job.id}`);
      await fs.mkdir(stagingRoot, { recursive: true });

      try {
        for (let index = 0; index < valid.length; index += 1) {
          if (signal.aborted) break;
          const item = valid[index];
          job.status = 'extracting';
          job.phaseMessage = '正在抽帧';
          job.currentVideo = {
            index: index + 1,
            total: valid.length,
            relativePath: item.relativePath,
            framesWritten: 0,
            estimatedFrames: item.estimatedFrames,
          };
          job.framesWritten = job.completedFrames;
          const destination = destinations.get(item.relativePath);
          const finalDir = destination.relativeDirectory
            ? path.join(runDir, destination.relativeDirectory)
            : runDir;
          const stagingDir = path.join(stagingRoot, String(index + 1));
          let count = 0;
          try {
            const result = await extractFrames({
              filePath: item.absolutePath,
              streamIndex: item.streamIndex,
              frameRate: params.frameRate,
              stagingDir,
              filePrefix: destination.filePrefix,
              signal,
              onProgress: (frames) => {
                count = frames;
                job.currentVideo.framesWritten = frames;
                job.framesWritten = job.completedFrames + frames;
              },
            });
            if (signal.aborted) throw abortError();
            count = result.frameCount;
            await fs.mkdir(finalDir, { recursive: true });
            const stagedFiles = await fs.readdir(stagingDir, { withFileTypes: true });
            const movedFiles = [];
            try {
              for (const stagedFile of stagedFiles) {
                if (!stagedFile.isFile()) continue;
                const from = path.join(stagingDir, stagedFile.name);
                const to = path.join(finalDir, stagedFile.name);
                if (await statIfExists(to)) {
                  throw new Error(`目标文件已存在，未覆盖：${to}`);
                }
                await fs.rename(from, to);
                movedFiles.push(to);
              }
            } catch (moveError) {
              for (const movedFile of movedFiles) {
                await fs.rm(movedFile, { force: true }).catch(() => {});
              }
              throw moveError;
            }
            await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
            job.completedFrames += count;
            job.framesWritten = job.completedFrames;
            job.videosSucceeded += 1;
            job.currentVideo = null;
          } catch (error) {
            if (isAbort(error) || signal.aborted) break;
            job.failures.push({ relativePath: item.relativePath, message: messageOf(error) });
            job.videosFailed = job.failures.length;
            job.framesWritten = job.completedFrames;
            job.currentVideo = null;
            await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
          }
        }
      } finally {
        await fs.rm(stagingRoot, { recursive: true, force: true }).catch(() => {});
      }

      if (signal.aborted) {
        job.status = 'cancelled';
        job.cancelling = false;
        job.phaseMessage = '已取消';
        job.currentVideo = null;
        job.framesWritten = job.completedFrames;
        if (job.completedFrames === 0) {
          await fs.rm(runDir, { recursive: true, force: true }).catch(() => {});
          job.runDir = null;
        }
      } else if (job.videosSucceeded === 0) {
        await fs.rm(runDir, { recursive: true, force: true }).catch(() => {});
        job.runDir = null;
        markFailed('所有视频都处理失败');
      } else {
        job.status = 'completed';
        job.phaseMessage = '抽帧完成';
        job.currentVideo = null;
      }
      job.finishedAt = this.#now().toISOString();
    } catch (error) {
      if (isAbort(error) || signal.aborted) {
        job.status = 'cancelled';
        job.cancelling = false;
        job.phaseMessage = '已取消';
        job.currentVideo = null;
        job.framesWritten = job.completedFrames;
        job.finishedAt = this.#now().toISOString();
        if (job.runDir && job.completedFrames === 0) {
          await fs.rm(job.runDir, { recursive: true, force: true }).catch(() => {});
          job.runDir = null;
        }
      } else {
        markFailed(messageOf(error));
      }
    } finally {
      if (this.#job === job) {
        this.#controller = null;
      }
    }
  }
}

export const ffmpegExecutable = ffmpegPath;
export const ffprobeExecutable = ffprobePath;
