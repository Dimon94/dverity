// ==========================================================================
// L4: 校验文案与 smyw 方案结构后归档 plan-v<N>.json，成功返回 plan.json 绝对路径。
// L5: smyw 校验进程最多运行 10 秒。超时或校验失败以 BLOCKED 退出，不写归档。
// L6: 核验源路径 → 校验正整数版本与文案 → smyw serve --check → 写入原字节归档。
// ==========================================================================
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPreviewCopy } from '../copy-lint.mjs';
import { requirePlanVersion } from '../feedback.mjs';
import { assertPreviewTarget, previewDirectory } from '../preview-dir.mjs';
import { PreviewError } from '../preview-error.mjs';
import { checkPreview } from '../render.mjs';

function readPlan(path) {
  try {
    const bytes = readFileSync(path);
    return { bytes, plan: JSON.parse(bytes.toString('utf8')) };
  } catch (error) {
    throw new PreviewError('BLOCKED', `无法读取 Spec 预览输入 ${path}：${error.message}`);
  }
}

export function build(ref) {
  const directory = previewDirectory(ref);
  const source = join(directory, 'plan.json');
  assertPreviewTarget(source, directory);
  const { bytes, plan } = readPlan(source);
  const version = requirePlanVersion(plan, source);
  const archive = join(directory, `plan-v${version}.json`);
  assertPreviewTarget(archive, directory);
  assertPreviewCopy(plan);
  checkPreview(source);
  writeFileSync(archive, bytes);
  assertPreviewTarget(archive, directory);
  return source;
}
