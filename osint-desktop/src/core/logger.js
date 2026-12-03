'use strict';

// 本地运行日志：分级写入 userData/app.log，支持导出。
// 敏感字段在写入前由调用侧脱敏；本模块不记录 Cookie / Token / 会话串。

const fs = require('fs');
const path = require('path');

const USER_DIR = path.join(__dirname, '..', '..', '.userdata');
const LOG_FILE = path.join(USER_DIR, 'app.log');
const MAX_LINES = 5000;

function write(level, msg, meta) {
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      msg: String(msg == null ? '' : msg),
      meta: meta || null,
    }) + '\n';
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch (e) { /* 日志失败不阻断主流程 */ }
}

function info(msg, meta) { write('INFO', msg, meta); }
function warn(msg, meta) { write('WARN', msg, meta); }
function error(msg, meta) { write('ERROR', msg, meta); }

function read(limit) {
  try {
    if (!fs.existsSync(LOG_FILE)) return [];
    const lines = fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/).filter(Boolean);
    const n = limit || MAX_LINES;
    return lines.slice(-n).map((l) => { try { return JSON.parse(l); } catch (e) { return { raw: l }; } });
  } catch (e) {
    return [];
  }
}

function clear() {
  try { if (fs.existsSync(LOG_FILE)) fs.unlinkSync(LOG_FILE); } catch (e) { /* ignore */ }
}

module.exports = { info, warn, error, read, clear, LOG_FILE };
