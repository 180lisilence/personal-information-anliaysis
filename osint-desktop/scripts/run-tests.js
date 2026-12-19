'use strict';

// 离线测试批量运行器：顺序执行所有非 exe 冒烟的测试脚本，聚合退出码。
// 用法：node scripts/run-tests.js
// 退出码：全部通过 0；任一失败 1。

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

// 仅纳入可在无真实设备 / 无打包 exe 环境下运行的离线套件；
// test-exe-* 依赖打包产物在 3999 端口运行，单独由 test:smoke 触发。
const SUITES = [
  'test-offsec.js',
  'test-offsec-live.js',
  'test-custom.js',
  'test-lookup.js',
  'test-mt.js',
  'test-scanners.js',
  'test-rule-probe.js',
  'test-standard.js',
  'test-tg.js',
  'test-api.js',
  'test-full.js',
  'test-batch.js',
  'test-connect.js',
  'test-discover.js',
  'test-autopwn.js',
  'test-quick.js',
  'test-security.js',
  'test-tasks.js',
  'test-filters.js',
  'test-graph.js',
  'test-version.js',
  'test-feedback.js',
];

function main() {
  let failed = 0;
  const results = [];

  for (const file of SUITES) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) {
      console.warn(`[skip] 缺少 ${file}`);
      continue;
    }
    process.stdout.write(`\n=== ${file} ===\n`);
    const env = Object.assign({}, process.env, { OSINT_EXPERIMENTAL: '1' });
    const r = spawnSync(process.execPath, [file], { cwd: root, stdio: 'inherit', env });
    const ok = r.status === 0;
    results.push({ file, ok });
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${file} (exit=${r.status})`);
  }

  console.log('\n========== 汇总 ==========');
  results.forEach((r) => console.log(`${r.ok ? '✓' : '✗'} ${r.file}`));
  console.log(`\n通过 ${results.length - failed} / ${results.length}，失败 ${failed}`);
  process.exit(failed ? 1 : 0);
}

main();
