import path from 'node:path';
import { ExtractionManager } from './extract.js';
import { API_PREFIX, createExtractionHandler } from './http.js';

export const inject = ['webServer'];

export function apply(ctx, rawConfig = {}) {
  const config = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const workspaceRoot = config.workspaceRoot
    ? path.resolve(String(config.workspaceRoot))
    : process.cwd();
  const manager = new ExtractionManager({ workspaceRoot });

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: createExtractionHandler(manager),
    auth: 'required',
  }));
  ctx.effect(() => () => {
    void manager.dispose();
  });
}
