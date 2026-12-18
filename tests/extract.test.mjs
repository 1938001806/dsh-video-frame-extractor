import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import {
  ExtractionManager,
  createRunDirectory,
  ffmpegExecutable,
  isActiveJob,
} from '../extract.js';
import { createExtractionHandler } from '../http.js';

let root;
let input;

function run(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString('utf8')).slice(-8000); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `${exe} exited with ${code}`));
    });
  });
}

async function makeVideo(file, { duration, size = '160x120', rate = 10 }) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await run(ffmpegExecutable, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `testsrc2=duration=${duration}:size=${size}:rate=${rate}`,
    '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file,
  ]);
}

async function waitForTerminal(manager, timeoutMs = 40_000) {
  const started = Date.now();
  for (;;) {
    const job = manager.snapshot().job;
    if (job && !isActiveJob(job)) return job;
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for job');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function walkFiles(directory) {
  const out = [];
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else out.push(full);
    }
  }
  await walk(directory);
  return out;
}

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'vfe-test-'));
  input = path.join(root, 'input');
  await makeVideo(path.join(input, 'main.mp4'), { duration: 3, rate: 30, size: '320x240' });
  await fs.mkdir(path.join(input, '素材 A', '子目录 && 空格'), { recursive: true });
  await fs.copyFile(path.join(input, 'main.mp4'), path.join(input, '素材 A', '子目录 && 空格', 'clip.mp4'));
  await fs.mkdir(path.join(input, 'folder'), { recursive: true });
  await fs.copyFile(path.join(input, 'main.mp4'), path.join(input, 'folder.mp4'));
  await fs.copyFile(path.join(input, 'main.mp4'), path.join(input, 'folder', 'inner.mp4'));

  const small = path.join(root, 'small.mp4');
  await makeVideo(small, { duration: 1, rate: 10 });
  await fs.copyFile(small, path.join(input, 'same.mp4'));
  await fs.copyFile(small, path.join(input, 'same.mov'));
  await fs.copyFile(small, path.join(input, 'low.mp4'));
  await fs.writeFile(path.join(input, 'corrupt.mp4'), 'this is not a video');
  await fs.writeFile(path.join(input, 'notes.txt'), 'not a video');

  await fs.mkdir(path.join(root, 'low-only'), { recursive: true });
  await fs.copyFile(small, path.join(root, 'low-only', 'low.mp4'));

  await fs.mkdir(path.join(root, 'dense-only'), { recursive: true });
  await fs.copyFile(path.join(input, 'main.mp4'), path.join(root, 'dense-only', 'main.mp4'));
});

after(async () => {
  if (root) await fs.rm(root, { recursive: true, force: true });
});

test('preview, extraction, folder-based output and same-folder disambiguation', async () => {
  const manager = new ExtractionManager({ workspaceRoot: root });
  const preview = await manager.preview({ inputDir: 'input', outputDir: 'output', frameRate: '2' });
  assert.equal(preview.videosFound, 8);
  assert.equal(preview.videosValid, 7);
  assert.equal(preview.videosFailed, 1);
  assert.equal(preview.estimatedFrames, 30);
  assert.equal(preview.failures[0].relativePath, 'corrupt.mp4');

  const started = await manager.start({ inputDir: 'input', outputDir: 'output', frameRate: '2' });
  assert.ok(isActiveJob(started.job));
  await assert.rejects(
    manager.start({ inputDir: 'input', outputDir: 'output2', frameRate: '2' }),
    /已有一个抽帧任务/,
  );
  const job = await waitForTerminal(manager);
  assert.equal(job.status, 'completed');
  assert.equal(job.videosFound, 8);
  assert.equal(job.videosSucceeded, 7);
  assert.equal(job.videosFailed, 1);
  assert.equal(job.framesWritten, 30);
  assert.equal(job.completedFrames, 30);
  assert.match(job.runDirectoryName, /^\d{8}_\d{6}(_\d+)?$/);
  assert.equal(job.failures.length, 1);
  assert.equal(job.failures[0].relativePath, 'corrupt.mp4');
  assert.ok(await exists(job.runDir));

  const all = await walkFiles(job.runDir);
  const jpgs = all.filter((file) => file.endsWith('.jpg'));
  assert.equal(jpgs.length, 30);
  assert.ok(all.every((file) => !file.includes('.video-frame-extractor-')));

  const relativeDirs = [...new Set(jpgs.map((file) => path.relative(job.runDir, path.dirname(file)) || '.'))].sort();
  assert.deepEqual(relativeDirs, ['.', 'folder', path.join('素材 A', '子目录 && 空格')].sort());

  const mainNames = (await fs.readdir(job.runDir)).filter((name) => name.startsWith('main.mp4__')).sort();
  assert.deepEqual(mainNames, [
    'main.mp4__000001_t00-00-00.000.jpg',
    'main.mp4__000002_t00-00-00.500.jpg',
    'main.mp4__000003_t00-00-01.000.jpg',
    'main.mp4__000004_t00-00-01.500.jpg',
    'main.mp4__000005_t00-00-02.000.jpg',
    'main.mp4__000006_t00-00-02.500.jpg',
  ]);
  const jpeg = await fs.readFile(path.join(job.runDir, mainNames[0]));
  assert.equal(jpeg[0], 0xff);
  assert.equal(jpeg[1], 0xd8);
  assert.equal(jpeg[2], 0xff);

  assert.ok(await exists(path.join(job.runDir, '素材 A', '子目录 && 空格', '000006_t00-00-02.500.jpg')));
  assert.ok(await exists(path.join(job.runDir, 'folder', '000001_t00-00-00.000.jpg')));
  assert.equal((await fs.readdir(path.join(job.runDir, 'folder'))).filter((name) => name.endsWith('.jpg')).length, 6);

  assert.ok(await exists(path.join(job.runDir, 'same.mp4__000002_t00-00-00.500.jpg')));
  assert.ok(await exists(path.join(job.runDir, 'same.mov__000002_t00-00-00.500.jpg')));
  assert.ok(await exists(path.join(job.runDir, 'low.mp4__000002_t00-00-00.500.jpg')));
  assert.ok(await exists(path.join(job.runDir, 'folder.mp4__000001_t00-00-00.000.jpg')));
  for (const file of jpgs) {
    assert.match(path.basename(file), /^(?:.+\.(?:mp4|mov)__)?\d{6}_t\d{2}-\d{2}-\d{2}\.\d{3}\.jpg$/);
  }
});

test('frame rate above source rate never invents frames', async () => {
  const manager = new ExtractionManager({ workspaceRoot: root });
  const preview = await manager.preview({ inputDir: 'low-only', outputDir: 'output-high', frameRate: '1000' });
  assert.equal(preview.notes.length, 1);
  assert.equal(preview.estimatedFrames, 10);
  const started = await manager.start({ inputDir: 'low-only', outputDir: 'output-high', frameRate: '1000' });
  assert.ok(started.job);
  const job = await waitForTerminal(manager);
  assert.equal(job.status, 'completed');
  assert.equal(job.videosSucceeded, 1);
  assert.equal(job.framesWritten, 10);
  assert.equal(job.notes.length, 1);
  assert.ok(await exists(path.join(job.runDir, '000010_t00-00-00.900.jpg')));
});

test('a fractional target rate does not collapse to every second source frame', async () => {
  const manager = new ExtractionManager({ workspaceRoot: root });
  const preview = await manager.preview({ inputDir: 'dense-only', outputDir: 'output-fractional', frameRate: '24' });
  assert.equal(preview.videosValid, 1);
  assert.equal(preview.estimatedFrames, 72);
  const started = await manager.start({ inputDir: 'dense-only', outputDir: 'output-fractional', frameRate: '24' });
  assert.ok(started.job);
  const job = await waitForTerminal(manager);
  assert.equal(job.status, 'completed');
  assert.equal(job.framesWritten, 72);
  const names = (await fs.readdir(job.runDir)).filter((name) => name.endsWith('.jpg')).sort();
  assert.equal(names.length, 72);
  assert.equal(names[1], '000002_t00-00-00.067.jpg');
  assert.equal(names[2], '000003_t00-00-00.100.jpg');
  assert.equal(names[3], '000004_t00-00-00.133.jpg');
});

test('a run always receives a fresh timestamp directory', async () => {
  const fixed = new Date(2026, 11, 18, 17, 5, 0);
  const first = await createRunDirectory(path.join(root, 'fresh'), fixed);
  const second = await createRunDirectory(path.join(root, 'fresh'), fixed);
  assert.notEqual(first.runDirectoryName, second.runDirectoryName);
  assert.equal(first.runDirectoryName, '20261218_170500');
  assert.equal(second.runDirectoryName, '20261218_170500_2');
});

test('cancel stops the active job and leaves no staging directory', async () => {
  const manager = new ExtractionManager({ workspaceRoot: root });
  const started = await manager.start({ inputDir: 'input', outputDir: 'output-cancel', frameRate: '30' });
  const cancelled = manager.cancel(started.job.id);
  assert.equal(cancelled.job.status, 'cancelling');
  const job = await waitForTerminal(manager);
  assert.equal(job.status, 'cancelled');
  if (job.runDir) {
    assert.ok(!(await fs.readdir(job.runDir)).some((name) => name.startsWith('.video-frame-extractor-')));
  }
  assert.throws(() => manager.cancel(job.id), /没有正在运行/);
});

test('HTTP API previews, starts, polls and reports validation errors', async () => {
  const manager = new ExtractionManager({ workspaceRoot: root });
  const server = http.createServer(createExtractionHandler(manager));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}/video-frame-extractor/api`;
  try {
    const initial = await fetch(`${base}/state`).then((response) => response.json());
    assert.equal(initial.job, null);

    const previewResponse = await fetch(`${base}/preview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputDir: 'low-only', outputDir: 'output-api', frameRate: '2' }),
    });
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.equal(preview.preview.videosValid, 1);

    const invalidResponse = await fetch(`${base}/preview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputDir: 'missing', outputDir: 'output-api', frameRate: '2' }),
    });
    assert.equal(invalidResponse.status, 400);
    assert.match((await invalidResponse.json()).error, /视频文件夹不存在/);

    const startResponse = await fetch(`${base}/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputDir: 'low-only', outputDir: 'output-api', frameRate: '2' }),
    });
    assert.equal(startResponse.status, 200);
    const started = await startResponse.json();
    assert.ok(started.job.id);

    let job = started.job;
    const deadline = Date.now() + 20_000;
    while (isActiveJob(job) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      job = (await fetch(`${base}/state`).then((response) => response.json())).job;
    }
    assert.equal(job.status, 'completed');
    assert.equal(job.framesWritten, 2);

    const lateCancel = await fetch(`${base}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jobId: job.id }),
    });
    assert.equal(lateCancel.status, 409);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await manager.dispose();
  }
});
