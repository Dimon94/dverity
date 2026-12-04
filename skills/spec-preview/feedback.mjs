// L3: build、confirm 与 changes 共用正安全整数版本的校验规则。
// L5: 确认依据来自 smyw v0.3.0 的实时确认文件（approved-vN.md）或导出反馈头与批注节。
import { readFileSync } from 'node:fs';
import { PreviewError } from './preview-error.mjs';

export function readEvidence(path, recovery) {
  try {
    return readFileSync(path);
  } catch (error) {
    throw new PreviewError('MissingEvidence', `无法读取 ${path}（${error.code}）。${recovery}`);
  }
}

export function readVersion(source) {
  const bytes = readEvidence(source, '请先生成 Spec 预览。');
  let plan;
  try {
    plan = JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    throw new PreviewError('BLOCKED', `无法解析 ${source}：${error.message}。请修正 plan.json 后重试。`);
  }
  return requirePlanVersion(plan, source);
}

export function requirePlanVersion(plan, source) {
  if (!Number.isSafeInteger(plan?.version) || plan.version < 1) {
    throw new PreviewError('BLOCKED', `${source} 缺少正整数版本。请修正 plan.json 后重试。`);
  }
  return plan.version;
}

function confirmedVersion(header) {
  const live = /^#[ \t]+方案已确认[ \t]+\(v([1-9]\d*)\)[ \t]*$/m.exec(header);
  if (live) return Number(live[1]);
  const exported = /^#[ \t]+方案评审反馈：[^\r\n]*\(v([1-9]\d*)\)[ \t]*$/m.exec(header);
  if (exported && /^>[ \t]+用户已确认方案/m.test(header)) return Number(exported[1]);
  return null;
}

export function assertFeedbackConfirmed(path, version) {
  const markdown = readEvidence(path, '请重新获取 smyw 确认反馈。').toString('utf8');
  const [header, ...sections] = markdown.split(/^##[ \t]+/m);
  const confirmed = confirmedVersion(header);
  if (confirmed === null) {
    throw new PreviewError('NotConfirmed', `${path} 缺少用户确认标记。请在预览中确认方案后重试。`);
  }
  if (confirmed !== version) {
    throw new PreviewError('NotConfirmed', `${path} 的确认未绑定当前方案 v${version}。请在该版本确认后重试。`);
  }
  const hasMustFix = sections
    .filter(section => /^(?:界面元素|流程变化|后端与数据库)?批注/.test(section))
    .some(section => /^\d+\.[ \t]+\[必须改(?=[ \t·\]])/m.test(section));
  if (hasMustFix) {
    throw new PreviewError('NotConfirmed', `${path} 仍有 v${version} 的「必须改」。请落实批注并呈现新版本。`);
  }
}
