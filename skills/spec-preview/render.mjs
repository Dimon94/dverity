// ==========================================================================
// L4: build、delta、compare 和 restore 共用 smyw 方案校验。成功后返回 plan.json 绝对路径。
// L5: source 为已核验的 plan.json 路径。smyw serve --check 最多运行 10 秒。
//     超时或校验失败均报 BLOCKED。
// ==========================================================================
import { spawnSync } from 'node:child_process';
import { PreviewError } from './preview-error.mjs';
import { smywScripts } from './smyw.mjs';

const checkTimeoutMs = 10_000;

export function checkPreview(source) {
  const { serve } = smywScripts();
  const result = spawnSync(process.execPath, [serve, source, '--check'], {
    stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: checkTimeoutMs, killSignal: 'SIGKILL',
  });
  if (result.error?.code === 'ETIMEDOUT') {
    throw new PreviewError('BLOCKED', `smyw 校验在 ${checkTimeoutMs / 1_000} 秒后超时：${source}。请检查预览目录后重试。`);
  }
  if (result.status !== 0) {
    const detail = result.stderr?.trim() || result.stdout?.trim() || result.error?.message || result.signal;
    throw new PreviewError('BLOCKED', `smyw 校验失败：${source}\n${detail}`);
  }
  return source;
}
