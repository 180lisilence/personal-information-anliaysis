'use strict';

// Python 运行环境检测：判断解释器、版本与可选在线源依赖（maigret / holehe）是否就绪，
// 供界面给出明确诊断，避免在线源静默失败。

const { execFileSync } = require('child_process');

const CANDIDATES = process.env.PYTHON ? [process.env.PYTHON] : ['python', 'python3', 'py'];

function tryRun(cmd, args, timeout = 6000) {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8', timeout, windowsHide: true });
    return { ok: true, out: String(out || '').trim() };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function detectInterpreter() {
  for (const bin of CANDIDATES) {
    const v = tryRun(bin, ['--version']);
    if (v.ok) return { bin, version: v.out };
  }
  return { bin: null, version: null, error: '未找到 Python 解释器（python / python3 / py）' };
}

function checkPackage(bin, pkg) {
  if (!bin) return { installed: false, reason: '无解释器' };
  const r = tryRun(bin, ['-c', `import ${pkg}`]);
  return { installed: r.ok, reason: r.ok ? '已安装' : '未安装（需 pip install ' + pkg + '）' };
}

function detect() {
  const interp = detectInterpreter();
  const packages = {
    maigret: checkPackage(interp.bin, 'maigret'),
    holehe: checkPackage(interp.bin, 'holehe'),
  };
  const ready = interp.bin && packages.maigret.installed && packages.holehe.installed;
  const diagnosis = [];
  if (!interp.bin) diagnosis.push('未检测到 Python 3.10+，在线社交/邮箱源不可用，离线底座不受影响。');
  if (!packages.maigret.installed) diagnosis.push('maigret 未安装：用户名跨站搜索降级。');
  if (!packages.holehe.installed) diagnosis.push('holehe 未安装：邮箱注册检测降级。');
  return {
    available: !!interp.bin,
    interpreter: interp.bin,
    version: interp.version,
    packages,
    ready,
    diagnosis,
  };
}

module.exports = { detect, checkPackage };
