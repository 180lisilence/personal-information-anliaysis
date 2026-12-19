'use strict';

// 外部工具适配辅助：定位可执行 / Python 脚本，受控 spawn，缺失即返回可诊断的降级信息。
// third_party/<tool>/ 作为可选安装位；工具未放置时扫描器优雅降级，不阻断其他数据源。

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const pythonenv = require('./pythonenv');

const TP = path.join(__dirname, '..', '..', 'third_party');
const PYTHON = process.env.PYTHON || 'python';

// 解析 third_party 下相对路径是否存在
function thirdPartyPath(rel) {
  const p = path.join(TP, rel);
  return fs.existsSync(p) ? p : null;
}

// 在 PATH 中查找可执行文件（Windows 下尝试 .exe/.cmd）
function which(bin) {
  const envPath = process.env.PATH || '';
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const cand = path.join(dir, bin + ext);
      try { if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand; } catch (e) { /* ignore */ }
    }
  }
  return null;
}

function locateBinary(bin, relPaths) {
  const onPath = which(bin);
  if (onPath) return onPath;
  for (const rel of relPaths || []) {
    const p = thirdPartyPath(rel);
    if (p) return p;
  }
  return null;
}

function locatePythonScript(rel) {
  return thirdPartyPath(rel);
}

function run(cmd, args, opts) {
  const timeout = (opts && opts.timeout) || 120000;
  const cwd = opts && opts.cwd;
  return new Promise((resolve) => {
    let p;
    try {
      p = spawn(cmd, args, { cwd, windowsHide: true });
    } catch (e) {
      return resolve({ code: -1, out: '', err: e.message });
    }
    let out = '';
    let err = '';
    if (p.stdout) p.stdout.on('data', (d) => (out += d));
    if (p.stderr) p.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => { try { p.kill(); } catch (e) {} }, timeout);
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
    p.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out, err: e.message }); });
  });
}

function pythonAvailable() {
  const env = pythonenv.detect();
  return !!env.interpreter;
}

module.exports = {
  TP,
  PYTHON,
  locateBinary,
  locatePythonScript,
  run,
  pythonAvailable,
};
