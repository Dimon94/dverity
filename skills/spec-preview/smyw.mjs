import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { PreviewError } from './preview-error.mjs';

// 解析到真实路径：上游脚本按真实路径判断入口，经软链调用会静默退出。
export function smywScripts() {
  const configured = process.env.SMYW_DIR || join(homedir(), '.agents/skills/smyw');
  let directory;
  try {
    directory = realpathSync(configured);
  } catch {
    throw new PreviewError('BLOCKED', `找不到 smyw：${configured}。请安装 smyw 或设置 SMYW_DIR。`);
  }
  return {
    serve: resolve(directory, 'scripts/serve.mjs'),
    bridge: resolve(directory, 'scripts/bridge.mjs'),
  };
}
