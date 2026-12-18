import { ExtractorError } from './extract.js';

export const API_PREFIX = '/video-frame-extractor/api';
const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res, status, payload, head = false) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.byteLength),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(head ? undefined : body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > MAX_BODY_BYTES) {
        fail(new ExtractorError('请求内容过大', 413));
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const text = Buffer.concat(chunks, total).toString('utf8');
      if (!text.trim()) {
        resolve({});
        return;
      }
      try {
        const value = JSON.parse(text);
        if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
        resolve(value);
      } catch {
        reject(new ExtractorError('请求内容不是有效的 JSON 对象', 400));
      }
    });
    req.on('error', (error) => fail(error));
    req.on('aborted', () => fail(new ExtractorError('请求已中断', 400)));
  });
}

export function createExtractionHandler(manager) {
  return async function handleExtractionRequest(req, res) {
    const method = String(req.method ?? 'GET').toUpperCase();
    const head = method === 'HEAD';
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (!url.pathname.startsWith(API_PREFIX)) {
        sendJson(res, 404, { error: '接口不存在' }, head);
        return;
      }
      let route = url.pathname.slice(API_PREFIX.length) || '/';
      if (route.length > 1 && route.endsWith('/')) route = route.slice(0, -1);

      if ((method === 'GET' || head) && route === '/state') {
        sendJson(res, 200, manager.snapshot(), head);
        return;
      }
      if (method === 'POST' && route === '/preview') {
        const body = await readBody(req);
        const preview = await manager.preview(body);
        sendJson(res, 200, { preview }, head);
        return;
      }
      if (method === 'POST' && route === '/start') {
        const body = await readBody(req);
        const snapshot = await manager.start(body);
        sendJson(res, 200, snapshot, head);
        return;
      }
      if (method === 'POST' && route === '/cancel') {
        const body = await readBody(req);
        const snapshot = manager.cancel(typeof body.jobId === 'string' ? body.jobId : undefined);
        sendJson(res, 200, snapshot, head);
        return;
      }
      sendJson(res, 404, { error: '接口不存在' }, head);
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error instanceof ExtractorError) {
        sendJson(res, error.status ?? 400, { error: error.message }, head);
        return;
      }
      console.error('[video-frame-extractor] API 处理失败', error);
      sendJson(res, 500, { error: error instanceof Error ? error.message : '未知错误' }, head);
    }
  };
}
