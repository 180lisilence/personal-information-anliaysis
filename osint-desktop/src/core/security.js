'use strict';

// 本地后端安全收口：
// 1. 仅绑定回环地址（在 server/index.js 的 listen 处指定 host）
// 2. Origin / CORS 白名单：拒绝跨站浏览器调用本地接口
// 3. 高风险（侦察 / 爆破 / 注入 / 接管）接口闸门：默认关闭，需进入实验/授权模式
// 4. 操作审计日志：记录高风险动作、目标与结果状态
// 5. 路径 / 命令注入输入防护工具

const fs = require('fs');
const path = require('path');
const config = require('./config');

const AUDIT_DIR = path.join(__dirname, '..', '..', '.userdata');
const AUDIT_FILE = path.join(AUDIT_DIR, 'audit.log');

// 允许的同源回环 Origin 后缀（host 为 localhost / 127.0.0.1 / ::1）
function isLoopbackOrigin(origin) {
  if (!origin) return false;
  try {
    const h = new URL(origin).hostname.toLowerCase();
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(h);
  } catch (e) {
    return false;
  }
}

// CORS / Origin 中间件：浏览器跨站请求一律拒绝；同源回环放行。
function corsSafe(req, res, next) {
  const origin = req.headers.origin;
  // 非浏览器请求（无 Origin，如本机脚本、测试）不做 Origin 强制
  if (origin && !isLoopbackOrigin(origin)) {
    res.status(403).json({ error: '拒绝跨站调用本地接口（Origin 不在白名单）' });
    return;
  }
  // 显式关闭宽松 CORS：不允许任意站点携带凭据访问
  res.setHeader('Access-Control-Allow-Origin', origin && isLoopbackOrigin(origin) ? origin : 'null');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Local-Token');
  next();
}

// 高风险功能是否启用：默认关闭，需配置 security.experimentalMode = true。
// 自动化测试可通过环境变量 OSINT_EXPERIMENTAL=1 旁路（不影响生产默认值）。
function isExperimentalEnabled() {
  if (process.env.OSINT_EXPERIMENTAL === '1') return true;
  return !!(config.security && config.security.experimentalMode);
}

// 路由闸门：返回 403 JSON 表示高风险功能未启用
function requireExperimental(req, res, next) {
  if (isExperimentalEnabled()) return next();
  res.status(403).json({
    error: '高风险功能未启用：侦察 / 爆破 / 注入 / 接管类操作需在配置中开启实验/授权模式',
    code: 'EXPERIMENTAL_DISABLED',
  });
}

// 可选本地令牌闸门：config.security.requireToken 开启后，校验 X-Local-Token。
// 未开启时完全放行；开启但未配置 localToken 时 fail-closed（401）。
function authToken(req, res, next) {
  if (!(config.security && config.security.requireToken)) return next();
  const expected = String((config.security && config.security.localToken) || '');
  const provided = String(req.headers['x-local-token'] || '');
  if (expected && provided === expected) return next();
  res.status(401).json({ error: '未授权：本地令牌校验失败', code: 'UNAUTHORIZED' });
}

// ---- 审计日志 ----
function audit(action, target, detail) {
  try {
    fs.mkdirSync(AUDIT_DIR, { recursive: true });
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      action: String(action || ''),
      target: String(target || ''),
      detail: detail || null,
    }) + '\n';
    fs.appendFileSync(AUDIT_FILE, line, 'utf8');
  } catch (e) {
    // 审计失败不阻断主流程
  }
}

function readAudit(limit) {
  try {
    if (!fs.existsSync(AUDIT_FILE)) return [];
    const lines = fs.readFileSync(AUDIT_FILE, 'utf8').split(/\r?\n/).filter(Boolean);
    const n = limit || 200;
    return lines.slice(-n).map((l) => { try { return JSON.parse(l); } catch (e) { return { raw: l }; } });
  } catch (e) {
    return [];
  }
}

// ---- 输入防护 ----

// 拒绝路径穿越、绝对路径、空字节；返回安全后的字符串或抛错
function safePath(input) {
  const s = String(input == null ? '' : input);
  if (/\.\./.test(s)) throw new Error('路径包含非法的上级跳转');
  if (s.includes('\0')) throw new Error('路径包含空字节');
  if (/^([A-Za-z]:|[\\/])/.test(s)) throw new Error('不允许绝对路径');
  return s;
}

// 命令注入字符黑名单（用于拼接到 shell 命令的参数前）
const SHELL_BLACKLIST = /[;&|`$><\n\r]/;
function safeShellArg(input) {
  const s = String(input == null ? '' : input);
  if (SHELL_BLACKLIST.test(s)) throw new Error('参数包含命令注入字符');
  return s;
}

module.exports = {
  corsSafe,
  authToken,
  requireExperimental,
  isExperimentalEnabled,
  audit,
  readAudit,
  safePath,
  safeShellArg,
  isLoopbackOrigin,
};
