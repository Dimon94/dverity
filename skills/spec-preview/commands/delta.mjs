// ==========================================================================
// L4: 无锁定预览时，在缓存中生成 stage: done 的 v1 plan.json 与 delta.html，返回 plan.json 绝对路径。
// L5: 改动项 id 唯一。页面与节点双侧需截图，步骤与后端双侧需代码坐标。
//     任一侧提供检查输出时，两侧均需提供。MissingEvidence 逐行列出缺项。
// L6: 校验证据 → 排除已有 Spec 预览 → 核验目标 → 写入并经 smyw --check 校验 → 写归档。
//     同一 ref 可重跑并更新变更预览。实际锁定行由调用方按预览门判断。
// ==========================================================================
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPreviewTarget, previewDirectory } from '../preview-dir.mjs';
import { PreviewError } from '../preview-error.mjs';
import { checkPreview } from '../render.mjs';

const kinds = new Set(['page', 'node', 'step', 'backend']);
const changes = new Set(['added', 'removed', 'modified']);
const sides = ['before', 'after'];
const nonempty = value => typeof value === 'string' && value.trim() !== '';
const hasScreenshot = kind => kind === 'page' || kind === 'node';

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new PreviewError('BLOCKED', '请提供至少一个改动项。');
  }
  const ids = new Set();
  for (const [index, item] of items.entries()) {
    if (!nonempty(item?.id) || !kinds.has(item.kind) || !changes.has(item.change)) {
      throw new PreviewError('BLOCKED', `改动项 items[${index}] 需要非空 id、有效 kind 和 change。`);
    }
    const id = item.id.trim();
    if (ids.has(id)) throw new PreviewError('BLOCKED', `改动项 id 重复：${id}。`);
    ids.add(id);
  }
  const missing = items.flatMap(missingEvidence);
  if (missing.length) {
    throw new PreviewError('MissingEvidence', `请补齐改前和改后证据。\n${missing.join('\n')}`);
  }
  return ids;
}

function missingEvidence({ id, kind, before, after }) {
  const required = hasScreenshot(kind) ? 'screenshot' : 'code';
  const valid = required === 'screenshot' ? nonempty : value =>
    Array.isArray(value) && value.length > 0 && value.every(nonempty);
  const checkRequired = before?.check !== undefined || after?.check !== undefined;
  const evidence = { before, after };
  const missing = [];
  for (const side of sides) {
    if (!valid(evidence[side]?.[required])) missing.push(`${id}.${side}.${required}`);
    if (checkRequired && !nonempty(evidence[side]?.check)) missing.push(`${id}.${side}.check`);
  }
  return missing;
}

function isDeltaVersion(path) {
  try {
    const plan = JSON.parse(readFileSync(path, 'utf8'));
    return plan?.stage === 'done' && plan.version === 1;
  } catch (error) {
    throw new PreviewError('BLOCKED', `无法核验预览文件 ${path}：${error.message}。请核对预览目录。`);
  }
}

function assertDeltaDirectory(directory) {
  if (!existsSync(directory)) return;
  const entries = readdirSync(directory);
  const isSpecPreview = entries.some(name => {
    if (/^feedback-v\d+\.(?:json|md)$/.test(name)) return true;
    const archive = /^plan-v(\d+)\.json$/.exec(name);
    if (archive && archive[1] !== '1') return true;
    if (name !== 'plan.json' && !archive) return false;
    return !isDeltaVersion(join(directory, name));
  });
  if (isSpecPreview) {
    throw new PreviewError('BLOCKED', `已有 Spec 预览：${directory}。请走对比页。`);
  }
}

function evidenceText(kind, { screenshot, code, check }) {
  const primary = hasScreenshot(kind) ? screenshot : code.join('\n');
  return check === undefined ? primary : `${primary}\n${check}`;
}

function evidenceFields({ kind, before, after }, field) {
  return { [field]: evidenceText(kind, after), before: { [field]: evidenceText(kind, before) } };
}

function extraIds(ids) {
  let serial = 0;
  return () => {
    let id;
    do { id = `delta-group-${++serial}`; } while (ids.has(id));
    return id;
  };
}

function deltaPage(item, nextId) {
  const { id, kind, change } = item;
  const before = evidenceText(kind, item.before);
  const after = evidenceText(kind, item.after);
  if (kind === 'page') {
    return {
      id, name: after, change, html: 'delta.html',
      changes: [{ id: nextId(), type: change, title: after, note: before }],
    };
  }
  return {
    id: nextId(), name: id, html: 'delta.html',
    changes: [{ id, type: change, title: after, note: before }],
  };
}

function deltaHtml(ref, items) {
  const rows = items.map(item => [
    `<section data-item="${escapeHtml(item.id)}">`,
    `<h2>${escapeHtml(item.id)} (${escapeHtml(item.kind)} · ${escapeHtml(item.change)})</h2>`,
    `<pre class="before">${escapeHtml(evidenceText(item.kind, item.before))}</pre>`,
    `<pre class="after">${escapeHtml(evidenceText(item.kind, item.after))}</pre>`,
    '</section>',
  ].join('\n')).join('\n');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(ref.repo)} · ${escapeHtml(ref.issue)}</title></head><body>${rows}</body></html>\n`;
}

function deltaPlan(ref, items, nextId) {
  const plan = { title: `${ref.repo} · ${ref.issue}`, stage: 'done', version: 1, pages: [], flows: [], backend: [] };
  const steps = [];
  const backendItems = [];
  const context = [];
  for (const item of items) {
    const { id, kind, change } = item;
    if (hasScreenshot(kind)) plan.pages.push(deltaPage(item, nextId));
    if (kind === 'step') steps.push({ id, change, actor: 'system', ...evidenceFields(item, 'text') });
    if (kind === 'backend') backendItems.push({ id, change, kind: 'field', name: id, ...evidenceFields(item, 'note') });
    if (change !== 'modified') context.push(deltaContext(item, nextId()));
  }
  if (!plan.pages.length) {
    plan.pages.push({ id: nextId(), name: '变更摘要', html: 'delta.html' });
  }
  if (steps.length) plan.flows.push({ id: nextId(), name: '流程证据', steps });
  if (context.length) plan.flows.push({ id: nextId(), name: '增删项证据', steps: context });
  if (backendItems.length) plan.backend.push({ id: nextId(), kind: 'service', name: '后端证据', items: backendItems });
  return plan;
}

function deltaContext(item, id) {
  const { id: itemId, kind, before, after } = item;
  return {
    id, actor: 'system',
    text: `${itemId}\n${evidenceText(kind, after)}`,
    before: { text: `${itemId}\n${evidenceText(kind, before)}` },
  };
}

export function delta(ref, items) {
  const ids = validateItems(items);
  const directory = previewDirectory(ref);
  const source = join(directory, 'plan.json');
  const archive = join(directory, 'plan-v1.json');
  const html = join(directory, 'delta.html');
  const targets = [source, archive, html];
  for (const target of targets) assertPreviewTarget(target, directory);
  assertDeltaDirectory(directory);

  const plan = JSON.stringify(deltaPlan(ref, items, extraIds(ids)), null, 2) + '\n';
  mkdirSync(directory, { recursive: true });
  writeFileSync(html, deltaHtml(ref, items));
  writeFileSync(source, plan);
  checkPreview(source);
  writeFileSync(archive, plan);
  for (const target of targets) assertPreviewTarget(target, directory);
  return source;
}
