import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { smywScripts } from '../smyw.mjs';

// 上游 smyw 0.2.0 起用此守卫判断入口；经软链调用时 argv[1] 与真实路径不等，脚本静默退出 0。
const guardedBuild = [
  "import { writeFileSync } from 'node:fs';",
  "import { resolve } from 'node:path';",
  "import { fileURLToPath } from 'node:url';",
  'const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));',
  "if (isMain) writeFileSync(process.argv[2], 'built');",
  '',
].join('\n');

test('SMYW_DIR 经软链时仍运行带入口守卫的构建与反馈脚本', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'spec-preview-smyw-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const checkout = join(directory, 'checkout', 'skills', 'smyw');
  mkdirSync(join(checkout, 'scripts'), { recursive: true });
  writeFileSync(join(checkout, 'scripts/build.mjs'), guardedBuild);
  writeFileSync(join(checkout, 'scripts/apply-feedback.mjs'), guardedBuild);
  const link = join(directory, 'smyw');
  symlinkSync(checkout, link);
  const originalDir = process.env.SMYW_DIR;
  t.after(() => {
    if (originalDir === undefined) delete process.env.SMYW_DIR;
    else process.env.SMYW_DIR = originalDir;
  });
  process.env.SMYW_DIR = link;

  for (const script of Object.values(smywScripts())) {
    const marker = join(directory, `${Math.random()}.out`);
    const result = spawnSync(process.execPath, [script, marker], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(marker), `${script} 经软链调用后未执行`);
    assert.equal(readFileSync(marker, 'utf8'), 'built');
  }
});
