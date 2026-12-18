window.__ModuleLoader__.load({
  id: '@local/video-frame-extractor',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState } = React;

    const NS = 'video-frame-extractor';
    const PANEL_ID = 'video-frame-extractor';
    const API = '/video-frame-extractor/api';
    const FORM_KEY = 'video-frame-extractor:form';
    const ACTIVE = new Set(['scanning', 'probing', 'extracting', 'cancelling']);

    const ZH = {
      nav: '视频抽帧',
      title: '视频抽帧',
      subtitle: '按每秒抽帧数，把文件夹里的视频保存成 JPEG 图片。',
      inputLabel: '视频文件夹',
      outputLabel: '输出文件夹',
      frameRateLabel: '帧率',
      perSecond: '张/秒',
      fpsHelp: '每秒抽 N 张，支持小数；例如 0.5 表示每 2 秒抽 1 张。',
      inputPlaceholder: '例如 D:\\视频素材',
      outputPlaceholder: '例如 D:\\抽帧结果',
      choose: '选择',
      choosing: '选择中…',
      pickInputAria: '选择视频文件夹',
      pickOutputAria: '选择输出文件夹',
      pickUnavailable: '当前界面无法打开文件夹选择器，请直接填写路径。',
      pickFailed: '打开文件夹选择器失败：{message}',
      start: '开始抽帧',
      starting: '正在启动…',
      checking: '正在检查视频…',
      needInput: '请先选择视频文件夹。',
      needOutput: '请先选择输出文件夹。',
      needFps: '帧率必须是大于 0 的数字。',
      fpsTooHigh: '帧率不能超过 1000 张/秒。',
      readingState: '正在读取任务状态…',
      readStateFailed: '读取任务状态失败：{message}',
      retry: '重试',
      confirmTitle: '确认抽帧',
      confirmBody: '找到 {videos} 个视频，预计约 {frames} 张图片。',
      confirmFailed: '其中 {count} 个无法读取，会记录并跳过。',
      confirmWarnings: '有 {count} 条文件夹警告。',
      confirmOther: '继续后会在输出文件夹里新建带时间的任务目录，保留原目录层级，图片直接放进视频所在的文件夹，不再为视频名单独建子文件夹。同一文件夹有多个视频时，会自动在帧文件名前加源视频文件名避免冲突。图片保持原分辨率，并统一为播放器显示的朝向。',
      confirmStart: '确认抽帧',
      confirmBack: '返回修改',
      previewNoVideos: '没有找到可处理的视频。请换一个文件夹，或先处理无法读取的视频。',
      currentJob: '当前任务',
      lastJob: '最近一次任务',
      statusScanning: '正在扫描',
      statusProbing: '正在检查',
      statusExtracting: '正在抽帧',
      statusCancelling: '正在取消',
      statusCompleted: '已完成',
      statusCancelled: '已取消',
      statusFailed: '失败',
      phaseScanning: '正在扫描视频文件夹…',
      phaseProbing: '正在检查视频 {done}/{total}…',
      phaseExtracting: '正在逐个处理视频…',
      phaseCancelling: '正在取消，等待当前视频的 ffmpeg 进程结束…',
      jobProgress: '已生成 {frames} 张 / 预计约 {total} 张',
      jobVideo: '第 {index}/{total} 个视频：{path}',
      summaryLine: '视频：成功 {success} 个，失败 {failed} 个，共发现 {found} 个。',
      jobOutput: '输出文件夹',
      jobFailures: '未能处理的视频（{count}）',
      jobNotes: '帧率高于源帧率的视频（{count}）',
      jobNotesNotice: '{count} 个视频的目标帧率高于源帧率，只提取实际存在的帧，不补重复帧。',
      jobWarnings: '文件夹警告（{count}）',
      jobPartial: '任务已取消；已经完成的视频和图片会保留。',
      cancelJob: '取消任务',
      cancellingButton: '正在取消…',
      pollFailed: '无法刷新任务状态：{message}。正在重试…',
    };

    const EN = {
      nav: 'Video frames',
      title: 'Extract video frames',
      subtitle: 'Save the videos in a folder as JPEG images at a chosen frame rate.',
      inputLabel: 'Video folder',
      outputLabel: 'Output folder',
      frameRateLabel: 'Frame rate',
      perSecond: 'images/second',
      fpsHelp: 'Extract N images per second. Decimals are allowed; for example, 0.5 saves one image every 2 seconds.',
      inputPlaceholder: 'For example, D:\\videos',
      outputPlaceholder: 'For example, D:\\frames',
      choose: 'Choose',
      choosing: 'Choosing…',
      pickInputAria: 'Choose video folder',
      pickOutputAria: 'Choose output folder',
      pickUnavailable: 'The folder picker is unavailable here. Type or paste the path instead.',
      pickFailed: 'Could not open the folder picker: {message}',
      start: 'Start extracting',
      starting: 'Starting…',
      checking: 'Checking videos…',
      needInput: 'Choose a video folder first.',
      needOutput: 'Choose an output folder first.',
      needFps: 'Frame rate must be a number greater than 0.',
      fpsTooHigh: 'Frame rate cannot exceed 1000 images per second.',
      readingState: 'Reading task status…',
      readStateFailed: 'Could not read task status: {message}',
      retry: 'Retry',
      confirmTitle: 'Confirm extraction',
      confirmBody: 'Found {videos} videos, with about {frames} images expected.',
      confirmFailed: '{count} cannot be read and will be skipped and reported.',
      confirmWarnings: '{count} folder warnings.',
      confirmOther: "A new timestamped task folder will be created inside the output folder. The original folder hierarchy is kept, and images go directly into each video's containing folder without creating a folder named after the video. If a folder contains several videos, the source video file name is added before each frame name to avoid collisions. Images keep their original resolution and are oriented as a normal player would show them.",
      confirmStart: 'Confirm extraction',
      confirmBack: 'Back',
      previewNoVideos: 'No processable videos were found. Choose another folder, or fix the unreadable files first.',
      currentJob: 'Current task',
      lastJob: 'Last task',
      statusScanning: 'Scanning',
      statusProbing: 'Checking',
      statusExtracting: 'Extracting',
      statusCancelling: 'Cancelling',
      statusCompleted: 'Completed',
      statusCancelled: 'Cancelled',
      statusFailed: 'Failed',
      phaseScanning: 'Scanning the video folder…',
      phaseProbing: 'Checking videos {done}/{total}…',
      phaseExtracting: 'Processing videos one at a time…',
      phaseCancelling: 'Cancelling and waiting for the current ffmpeg process to stop…',
      jobProgress: '{frames} images written / about {total} expected',
      jobVideo: 'Video {index}/{total}: {path}',
      summaryLine: 'Videos: {success} succeeded, {failed} failed, {found} found.',
      jobOutput: 'Output folder',
      jobFailures: 'Skipped or failed videos ({count})',
      jobNotes: 'Videos below the chosen frame rate ({count})',
      jobNotesNotice: '{count} videos have a lower source frame rate. Only actual frames are extracted; no duplicate frames are added.',
      jobWarnings: 'Folder warnings ({count})',
      jobPartial: 'The task was cancelled. Videos and images that already finished are kept.',
      cancelJob: 'Cancel task',
      cancellingButton: 'Cancelling…',
      pollFailed: 'Could not refresh task status: {message}. Retrying…',
    };

    const CSS = `
.vfe-page { height: 100%; overflow: auto; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.vfe-container { max-width: 880px; margin: 0 auto; padding: 26px 24px 44px; display: flex; flex-direction: column; gap: 16px; }
.vfe-header { display: flex; flex-direction: column; gap: 4px; }
.vfe-title { margin: 0; font-size: 24px; font-weight: 650; letter-spacing: -0.01em; }
.vfe-subtitle { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.vfe-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; padding: 18px; display: flex; flex-direction: column; gap: 14px; }
.vfe-confirm { border-color: var(--dsw-alias-brand-primary); }
.vfe-confirm:focus { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.vfe-field { display: flex; flex-direction: column; gap: 6px; }
.vfe-label { font-size: 13px; font-weight: 600; }
.vfe-input { width: 100%; min-width: 0; height: 36px; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 7px 10px; font: inherit; font-size: 13px; }
.vfe-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.72; }
.vfe-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; border-color: var(--dsw-alias-brand-primary); }
.vfe-input:disabled { opacity: 0.56; cursor: not-allowed; }
.vfe-path-row { display: flex; gap: 8px; align-items: stretch; }
.vfe-path-row .vfe-input { flex: 1; }
.vfe-fps-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.vfe-fps-row .vfe-input { width: 150px; }
.vfe-suffix { color: var(--dsw-alias-label-secondary); font-size: 13px; }
.vfe-help { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
.vfe-actions { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; }
.vfe-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); padding: 0 14px; font: inherit; font-size: 13px; line-height: 1.3; white-space: nowrap; cursor: pointer; }
.vfe-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.vfe-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.vfe-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.vfe-btn-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); font-weight: 600; }
.vfe-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); filter: brightness(1.08); }
.vfe-btn-danger { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l2)); background: transparent; }
.vfe-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.vfe-alert { box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 10px 12px; background: var(--dsw-alias-bg-base); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
.vfe-alert-error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l2)); }
.vfe-section-title { margin: 0; font-size: 16px; font-weight: 650; }
.vfe-job-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.vfe-badge { display: inline-flex; align-items: center; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; padding: 2px 9px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.vfe-badge-running { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 42%, var(--dsw-alias-border-l2)); }
.vfe-badge-success { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, var(--dsw-alias-border-l2)); }
.vfe-badge-error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l2)); }
.vfe-badge-neutral { color: var(--dsw-alias-label-secondary); }
.vfe-progress-track { width: 100%; height: 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); box-sizing: border-box; }
.vfe-progress-fill { height: 100%; background: var(--dsw-alias-brand-primary); transition: width 180ms ease; }
.vfe-progress-indeterminate { width: 36%; animation: vfe-indeterminate 1.3s ease-in-out infinite; }
@keyframes vfe-indeterminate { 0% { transform: translateX(-115%); } 100% { transform: translateX(310%); } }
.vfe-muted { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.6; }
.vfe-small { font-size: 12px; }
.vfe-break { overflow-wrap: anywhere; }
.vfe-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.vfe-stack { display: flex; flex-direction: column; gap: 6px; margin: 0; }
.vfe-details { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.vfe-details summary { cursor: pointer; font-weight: 500; }
.vfe-list { margin: 6px 0 0; padding-left: 18px; max-height: 180px; overflow: auto; line-height: 1.65; }
.vfe-list li { overflow-wrap: anywhere; margin: 2px 0; }
.vfe-code { font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; font-size: 12px; }
.vfe-loading { min-height: 180px; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.vfe-state { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
@media (max-width: 620px) {
  .vfe-container { padding: 18px 14px 32px; }
  .vfe-title { font-size: 22px; }
  .vfe-card { padding: 14px; }
  .vfe-path-row { flex-wrap: wrap; }
  .vfe-path-row .vfe-input { flex-basis: 180px; }
  .vfe-actions { justify-content: flex-start; }
}
@media (prefers-reduced-motion: reduce) {
  .vfe-progress-fill { transition: none; }
  .vfe-progress-indeterminate { animation: none; width: 36%; opacity: 0.7; transform: translateX(90%); }
}
`;

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error);
    }

    function fill(template, vars) {
      if (vars === undefined || vars === null) return template;
      return template.replace(/\{(\w+)\}/g, (whole, key) => (vars[key] === undefined || vars[key] === null ? whole : String(vars[key])));
    }

    function isActiveJob(job) {
      return Boolean(job && ACTIVE.has(job.status));
    }

    async function apiGet(route) {
      const response = await fetch(`${API}${route}`, {
        method: 'GET',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        // Fall back to the HTTP status below.
      }
      if (!response.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
      return payload;
    }

    async function apiPost(route, body) {
      const response = await fetch(`${API}${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        // Fall back to the HTTP status below.
      }
      if (!response.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
      return payload;
    }

    function readSavedForm() {
      try {
        const raw = window.localStorage.getItem(FORM_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && typeof saved === 'object') {
            return {
              inputDir: typeof saved.inputDir === 'string' ? saved.inputDir : '',
              outputDir: typeof saved.outputDir === 'string' ? saved.outputDir : '',
              fpsText: typeof saved.fpsText === 'string' ? saved.fpsText : '1',
            };
          }
        }
      } catch {
        // Saved form values are a convenience only.
      }
      return { inputDir: '', outputDir: '', fpsText: '1' };
    }

    function saveForm(inputDir, outputDir, fpsText) {
      try {
        window.localStorage.setItem(FORM_KEY, JSON.stringify({ inputDir, outputDir, fpsText }));
      } catch {
        // The extractor still works without localStorage.
      }
    }

    function progressPercent(job) {
      if (job.status === 'completed') return 100;
      if (!(job.estimatedFrames > 0)) return 0;
      return Math.max(0, Math.min(99, Math.floor((job.framesWritten / job.estimatedFrames) * 100)));
    }

    function statusMeta(job) {
      if (job.status === 'completed') return { key: 'statusCompleted', tone: 'success' };
      if (job.status === 'failed') return { key: 'statusFailed', tone: 'error' };
      if (job.status === 'cancelled') return { key: 'statusCancelled', tone: 'neutral' };
      if (job.status === 'cancelling') return { key: 'statusCancelling', tone: 'running' };
      if (job.status === 'scanning') return { key: 'statusScanning', tone: 'running' };
      if (job.status === 'probing') return { key: 'statusProbing', tone: 'running' };
      return { key: 'statusExtracting', tone: 'running' };
    }

    function phaseText(t, job) {
      if (job.status === 'scanning') return t('phaseScanning');
      if (job.status === 'probing') return t('phaseProbing', { done: job.probeDone ?? 0, total: job.probeTotal ?? job.videosFound ?? 0 });
      if (job.status === 'extracting') return t('phaseExtracting');
      if (job.status === 'cancelling') return t('phaseCancelling');
      return '';
    }

    function DetailsList({ title, items, t, open }) {
      if (!Array.isArray(items) || items.length === 0) return null;
      return h('details', { className: 'vfe-details', open: open ? true : undefined },
        h('summary', null, title),
        h('ul', { className: 'vfe-list' },
          items.map((item, index) => h('li', { key: `${item.relativePath ?? ''}-${index}` },
            item.relativePath ? h('span', { className: 'vfe-code' }, item.relativePath) : null,
            item.relativePath ? ' — ' : null,
            item.message ?? String(item),
          )),
        ),
      );
    }

    function JobCard({ job, t, onCancel, cancelPending }) {
      const active = isActiveJob(job);
      const meta = statusMeta(job);
      const indeterminate = job.status === 'scanning' || job.status === 'probing';
      const percent = progressPercent(job);
      const current = job.currentVideo;
      const phase = phaseText(t, job);
      const progressText = job.estimatedFrames > 0
        ? t('jobProgress', { frames: job.framesWritten, total: job.estimatedFrames })
        : '';
      const summaryText = job.videosFound > 0
        ? t('summaryLine', { success: job.videosSucceeded, failed: job.videosFailed, found: job.videosFound })
        : '';
      let terminalText = `${t(meta.key)}. ${summaryText} ${progressText}`.trim();
      if (job.status === 'failed' && job.error) {
        terminalText = `${t(meta.key)}. ${job.error}. ${summaryText}`;
      } else if (job.status === 'cancelled') {
        terminalText = `${t(meta.key)}. ${t('jobPartial')} ${progressText}`.trim();
      }
      const liveText = active ? phase : terminalText;

      return h('section', { className: 'vfe-card', 'aria-label': active ? t('currentJob') : t('lastJob') },
        h('div', { className: 'vfe-job-head' },
          h('h2', { className: 'vfe-section-title' }, active ? t('currentJob') : t('lastJob')),
          h('span', { className: `vfe-badge vfe-badge-${meta.tone}` }, t(meta.key)),
        ),
        h('p', { className: 'vfe-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, liveText),
        active && phase ? h('p', { className: 'vfe-muted' }, phase) : null,
        job.status === 'failed' && job.error ? h('div', { className: 'vfe-alert vfe-alert-error', role: 'alert' }, job.error) : null,
        job.status === 'cancelled' ? h('p', { className: 'vfe-muted' }, t('jobPartial')) : null,
        h('div', { className: 'vfe-progress-track', role: 'progressbar', 'aria-label': t(meta.key), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': indeterminate ? undefined : percent, 'aria-valuetext': indeterminate ? undefined : `${percent}%` },
          h('div', {
            className: `vfe-progress-fill${indeterminate ? ' vfe-progress-indeterminate' : ''}`,
            style: indeterminate ? undefined : { width: `${percent}%` },
            'aria-hidden': 'true',
          }),
        ),
        job.estimatedFrames > 0
          ? h('p', { className: 'vfe-muted' }, t('jobProgress', { frames: job.framesWritten, total: job.estimatedFrames }))
          : null,
        current
          ? h('div', { className: 'vfe-stack' },
              h('p', { className: 'vfe-muted vfe-break' }, t('jobVideo', { index: current.index, total: current.total, path: current.relativePath })), 
            )
          : null,
        job.videosFound > 0
          ? h('p', { className: 'vfe-muted' }, t('summaryLine', { success: job.videosSucceeded, failed: job.videosFailed, found: job.videosFound }))
          : null,
        job.runDir
          ? h('div', { className: 'vfe-stack' },
              h('span', { className: 'vfe-label' }, t('jobOutput')),
              h('code', { className: 'vfe-code vfe-break' }, job.runDir),
            )
          : null,
        (job.notes?.length ?? 0) > 0
          ? h('p', { className: 'vfe-muted' }, t('jobNotesNotice', { count: job.notes.length }))
          : null,
        h(DetailsList, {
          title: t('jobNotes', { count: job.notes?.length ?? 0 }),
          items: job.notes,
          t,
          open: false,
        }),
        h(DetailsList, {
          title: t('jobFailures', { count: job.failures?.length ?? 0 }),
          items: job.failures,
          t,
          open: !active && (job.failures?.length ?? 0) > 0,
        }),
        h(DetailsList, {
          title: t('jobWarnings', { count: job.warnings?.length ?? 0 }),
          items: job.warnings,
          t,
          open: false,
        }),
        active
          ? h('div', { className: 'vfe-actions' },
              h('button', {
                type: 'button',
                className: 'vfe-btn vfe-btn-danger',
                onClick: onCancel,
                disabled: job.status === 'cancelling' || cancelPending,
                'aria-busy': cancelPending || job.status === 'cancelling',
              }, job.status === 'cancelling' || cancelPending ? t('cancellingButton') : t('cancelJob')),
            )
          : null,
      );
    }

    function ExtractorPage(props) {
      const rawT = typeof props.t === 'function' ? props.t : (key) => ZH[key] ?? key;
      const t = (key, vars) => fill(rawT(key), vars);
      const initialRef = useRef(null);
      if (initialRef.current === null) initialRef.current = readSavedForm();

      const [inputDir, setInputDir] = useState(initialRef.current.inputDir);
      const [outputDir, setOutputDir] = useState(initialRef.current.outputDir);
      const [fpsText, setFpsText] = useState(initialRef.current.fpsText);
      const [job, setJob] = useState(null);
      const [loading, setLoading] = useState(true);
      const [loadError, setLoadError] = useState('');
      const [reloadKey, setReloadKey] = useState(0);
      const [preview, setPreview] = useState(null);
      const [preparing, setPreparing] = useState(false);
      const [starting, setStarting] = useState(false);
      const [picking, setPicking] = useState(null);
      const [error, setError] = useState('');
      const [pollError, setPollError] = useState('');
      const [cancelPending, setCancelPending] = useState(false);
      const confirmRef = useRef(null);
      const startButtonRef = useRef(null);
      const restoreStartFocus = useRef(false);

      const active = isActiveJob(job);
      const busy = active || preparing || starting || picking !== null;

      useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setLoadError('');
        apiGet('/state').then((payload) => {
          if (cancelled) return;
          const next = payload?.job ?? null;
          setJob(next);
          if (isActiveJob(next)) {
            setInputDir(next.inputDir);
            setOutputDir(next.outputDir);
            setFpsText(String(next.frameRate));
          }
        }).catch((nextError) => {
          if (!cancelled) setLoadError(messageOf(nextError));
        }).finally(() => {
          if (!cancelled) setLoading(false);
        });
        return () => { cancelled = true; };
      }, [reloadKey]);

      useEffect(() => {
        saveForm(inputDir, outputDir, fpsText);
      }, [inputDir, outputDir, fpsText]);

      useEffect(() => {
        if (preview) confirmRef.current?.focus();
      }, [preview]);

      useEffect(() => {
        if (!preview && restoreStartFocus.current) {
          restoreStartFocus.current = false;
          startButtonRef.current?.focus();
        }
      }, [preview]);

      useEffect(() => {
        if (!active) return undefined;
        let stopped = false;
        let timer = null;
        const schedule = (delay) => {
          if (!stopped) timer = setTimeout(tick, delay);
        };
        async function tick() {
          try {
            const payload = await apiGet('/state');
            if (stopped) return;
            const next = payload?.job ?? null;
            if (next) {
              setJob(next);
              setPollError('');
              if (isActiveJob(next)) schedule(700);
            } else {
              schedule(1000);
            }
          } catch (nextError) {
            if (!stopped) {
              setPollError(messageOf(nextError));
              schedule(1200);
            }
          }
        }
        schedule(250);
        return () => {
          stopped = true;
          if (timer) clearTimeout(timer);
        };
      }, [active]);

      function changeInput(value) {
        setInputDir(value);
        setPreview(null);
        setError('');
      }

      function changeOutput(value) {
        setOutputDir(value);
        setPreview(null);
        setError('');
      }

      function changeFps(value) {
        setFpsText(value);
        setPreview(null);
        setError('');
      }

      function dismissPreview() {
        restoreStartFocus.current = true;
        setPreview(null);
      }

      async function pick(kind) {
        if (busy || picking !== null) return;
        if (typeof props.pickDirectory !== 'function') {
          setError(t('pickUnavailable'));
          return;
        }
        setPicking(kind);
        setError('');
        try {
          const selected = await props.pickDirectory();
          if (typeof selected === 'string' && selected) {
            if (kind === 'input') changeInput(selected);
            else changeOutput(selected);
          }
        } catch (nextError) {
          setError(t('pickFailed', { message: messageOf(nextError) }));
        } finally {
          setPicking(null);
        }
      }

      function previewFields() {
        return { inputDir: inputDir.trim(), outputDir: outputDir.trim(), frameRate: fpsText.trim() };
      }

      function validateFields(fields) {
        if (!fields.inputDir) return t('needInput');
        if (!fields.outputDir) return t('needOutput');
        const rate = Number(fields.frameRate);
        if (!Number.isFinite(rate) || rate <= 0) return t('needFps');
        if (rate > 1000) return t('fpsTooHigh');
        return '';
      }

      async function requestPreview(event) {
        if (event) event.preventDefault();
        if (busy || preview) return;
        const fields = previewFields();
        const validation = validateFields(fields);
        if (validation) {
          setError(validation);
          return;
        }
        setError('');
        setPollError('');
        setPreparing(true);
        try {
          const payload = await apiPost('/preview', fields);
          setPreview(payload.preview);
        } catch (nextError) {
          setError(messageOf(nextError));
        } finally {
          setPreparing(false);
        }
      }

      async function confirmStart() {
        if (!preview || starting || !(preview.videosValid > 0)) return;
        setError('');
        setStarting(true);
        try {
          const payload = await apiPost('/start', {
            inputDir: preview.inputDir,
            outputDir: preview.outputDir,
            frameRate: preview.frameRate,
          });
          setJob(payload.job);
          setPreview(null);
          setInputDir(payload.job.inputDir);
          setOutputDir(payload.job.outputDir);
          setFpsText(String(payload.job.frameRate));
        } catch (nextError) {
          setError(messageOf(nextError));
        } finally {
          setStarting(false);
        }
      }

      async function cancelJob() {
        if (!job || cancelPending) return;
        setCancelPending(true);
        setError('');
        try {
          const payload = await apiPost('/cancel', { jobId: job.id });
          if (payload?.job) setJob(payload.job);
        } catch (nextError) {
          let refreshed = null;
          try {
            const payload = await apiGet('/state');
            refreshed = payload?.job ?? null;
            setJob(refreshed);
          } catch {
            // The original error remains visible below.
          }
          if (!refreshed || isActiveJob(refreshed)) setError(messageOf(nextError));
        } finally {
          setCancelPending(false);
        }
      }

      if (loading) {
        return h(React.Fragment, null,
          h('style', null, CSS),
          h('div', { className: 'vfe-page' },
            h('div', { className: 'vfe-container' },
              h('header', { className: 'vfe-header' },
                h('h1', { className: 'vfe-title' }, t('title')),
                h('p', { className: 'vfe-subtitle' }, t('subtitle')),
              ),
              h('div', { className: 'vfe-loading' }, t('readingState')),
            ),
          ),
        );
      }

      if (loadError) {
        return h(React.Fragment, null,
          h('style', null, CSS),
          h('div', { className: 'vfe-page' },
            h('div', { className: 'vfe-container' },
              h('header', { className: 'vfe-header' },
                h('h1', { className: 'vfe-title' }, t('title')),
                h('p', { className: 'vfe-subtitle' }, t('subtitle')),
              ),
              h('div', { className: 'vfe-card' },
                h('div', { className: 'vfe-alert vfe-alert-error', role: 'alert' }, t('readStateFailed', { message: loadError })),
                h('div', { className: 'vfe-actions' },
                  h('button', { type: 'button', className: 'vfe-btn vfe-btn-primary', onClick: () => setReloadKey((value) => value + 1) }, t('retry')),
                ),
              ),
            ),
          ),
        );
      }

      const fieldsDisabled = busy || starting;
      const canConfirm = preview && preview.videosValid > 0;
      const confirmCard = preview
        ? h('section', {
            ref: confirmRef,
            tabIndex: -1,
            className: 'vfe-card vfe-confirm',
            'aria-labelledby': 'vfe-confirm-title',
            'aria-describedby': 'vfe-confirm-summary',
          },
            h('h2', { id: 'vfe-confirm-title', className: 'vfe-section-title' }, t('confirmTitle')),
            h('div', { id: 'vfe-confirm-summary', className: 'vfe-stack' },
              canConfirm
                ? h('p', { className: 'vfe-muted' }, t('confirmBody', { videos: preview.videosFound, frames: preview.estimatedFrames }))
                : h('div', { className: 'vfe-alert vfe-alert-error', role: 'alert' }, t('previewNoVideos')),
              preview.videosFailed > 0
                ? h('p', { className: 'vfe-muted' }, t('confirmFailed', { count: preview.videosFailed }))
                : null,
              (preview.warnings?.length ?? 0) > 0
                ? h('p', { className: 'vfe-muted' }, t('confirmWarnings', { count: preview.warnings.length }))
                : null,
              canConfirm ? h('p', { className: 'vfe-muted' }, t('confirmOther')) : null,
              (preview.notes?.length ?? 0) > 0
                ? h('p', { className: 'vfe-muted' }, t('jobNotesNotice', { count: preview.notes.length }))
                : null,
            ),
            h(DetailsList, {
              title: t('jobFailures', { count: preview.failures?.length ?? 0 }),
              items: preview.failures,
              t,
              open: !canConfirm && (preview.failures?.length ?? 0) > 0,
            }),
            h(DetailsList, {
              title: t('jobWarnings', { count: preview.warnings?.length ?? 0 }),
              items: preview.warnings,
              t,
              open: false,
            }),
            h(DetailsList, {
              title: t('jobNotes', { count: preview.notes?.length ?? 0 }),
              items: preview.notes,
              t,
              open: false,
            }),
            h('div', { className: 'vfe-actions' },
              h('button', { type: 'button', className: 'vfe-btn', onClick: dismissPreview, disabled: starting }, t('confirmBack')),
              canConfirm
                ? h('button', {
                    type: 'button',
                    className: 'vfe-btn vfe-btn-primary',
                    onClick: confirmStart,
                    disabled: starting,
                    'aria-busy': starting,
                  }, starting ? t('starting') : t('confirmStart'))
                : null,
            ),
          )
        : null;

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'vfe-page' },
          h('div', { className: 'vfe-container' },
            h('header', { className: 'vfe-header' },
              h('h1', { className: 'vfe-title' }, t('title')),
              h('p', { className: 'vfe-subtitle' }, t('subtitle')),
            ),
            h('form', { className: 'vfe-card', onSubmit: requestPreview, noValidate: true },
              h('div', { className: 'vfe-field' },
                h('label', { className: 'vfe-label', htmlFor: 'vfe-input-dir' }, t('inputLabel')),
                h('div', { className: 'vfe-path-row' },
                  h('input', {
                    id: 'vfe-input-dir',
                    className: 'vfe-input',
                    type: 'text',
                    value: inputDir,
                    placeholder: t('inputPlaceholder'),
                    autoComplete: 'off',
                    spellCheck: false,
                    disabled: fieldsDisabled,
                    onChange: (event) => changeInput(event.target.value),
                  }),
                  h('button', {
                    type: 'button',
                    className: 'vfe-btn',
                    disabled: fieldsDisabled,
                    onClick: () => pick('input'),
                    'aria-label': t('pickInputAria'),
                    'aria-busy': picking === 'input',
                  }, picking === 'input' ? t('choosing') : t('choose')),
                ),
              ),
              h('div', { className: 'vfe-field' },
                h('label', { className: 'vfe-label', htmlFor: 'vfe-output-dir' }, t('outputLabel')),
                h('div', { className: 'vfe-path-row' },
                  h('input', {
                    id: 'vfe-output-dir',
                    className: 'vfe-input',
                    type: 'text',
                    value: outputDir,
                    placeholder: t('outputPlaceholder'),
                    autoComplete: 'off',
                    spellCheck: false,
                    disabled: fieldsDisabled,
                    onChange: (event) => changeOutput(event.target.value),
                  }),
                  h('button', {
                    type: 'button',
                    className: 'vfe-btn',
                    disabled: fieldsDisabled,
                    onClick: () => pick('output'),
                    'aria-label': t('pickOutputAria'),
                    'aria-busy': picking === 'output',
                  }, picking === 'output' ? t('choosing') : t('choose')),
                ),
              ),
              h('div', { className: 'vfe-field' },
                h('label', { className: 'vfe-label', htmlFor: 'vfe-fps' }, t('frameRateLabel')),
                h('div', { className: 'vfe-fps-row' },
                  h('input', {
                    id: 'vfe-fps',
                    className: 'vfe-input',
                    type: 'number',
                    value: fpsText,
                    min: '0.000001',
                    max: '1000',
                    step: 'any',
                    inputMode: 'decimal',
                    disabled: fieldsDisabled,
                    'aria-describedby': 'vfe-fps-help',
                    onChange: (event) => changeFps(event.target.value),
                  }),
                  h('span', { className: 'vfe-suffix' }, t('perSecond')),
                ),
                h('p', { className: 'vfe-help', id: 'vfe-fps-help' }, t('fpsHelp')),
              ),
              error ? h('div', { className: 'vfe-alert vfe-alert-error', role: 'alert' }, error) : null,
              h('div', { className: 'vfe-actions' },
                h('button', {
                  type: 'submit',
                  ref: startButtonRef,
                  className: 'vfe-btn vfe-btn-primary',
                  disabled: busy || preparing || Boolean(preview),
                  'aria-busy': preparing,
                }, preparing ? t('checking') : t('start')),
              ),
            ),
            confirmCard,
            pollError ? h('div', { className: 'vfe-alert vfe-alert-error', role: 'alert' }, t('pollFailed', { message: pollError })) : null,
            job ? h(JobCard, { job, t, onCancel: cancelJob, cancelPending }) : null,
          ),
        ),
      );
    }

    function ExtractorIcon({ size = 22, active = false }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 36 36',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { color: active ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-secondary)' },
      },
        h('rect', { x: 4.75, y: 7, width: 26.5, height: 22, rx: 4.5, stroke: 'currentColor', strokeWidth: 2.2 }),
        h('path', { d: 'M14.5 12.8L22.1 18L14.5 23.2Z', fill: 'currentColor' }),
        h('path', { d: 'M26.2 11.8h1.5M26.2 18h1.5M26.2 24.2h1.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      );
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NS);
      ctx.effect(() => ctx.locale.register(NS, 'zh', ZH));
      ctx.effect(() => ctx.locale.register(NS, 'en', EN));
      const pickDirectory = () => ctx.uiWorkspace.pickDirectory();
      function ExtractorSlot(props) {
        return h(ExtractorPage, { ...props, pickDirectory });
      }
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, ExtractorSlot));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 70,
        label: () => t('nav'),
        locale: NS,
      }, ExtractorIcon));
    }

    return { inject: ['slots', 'locale', 'uiWorkspace'], apply };
  },
});
