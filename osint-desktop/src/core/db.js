'use strict';

// SQLite 持久化层（node:sqlite 内置驱动，无需原生编译）。
// 存储任务、查询结果、数据源登记、证据与审计记录；替代早期纯 JSON 文件落盘。
// 数据库文件位于 userData/osint.db。

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const USER_DIR = path.join(__dirname, '..', '..', '.userdata');
const DB_FILE = path.join(USER_DIR, 'osint.db');

let db = null;

function ensureDb() {
  if (db) return db;
  fs.mkdirSync(USER_DIR, { recursive: true });
  db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      input TEXT,
      created_at TEXT,
      standard_json TEXT,
      profile_json TEXT
    );
    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      source TEXT,
      valid INTEGER,
      data_json TEXT,
      error TEXT,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE,
      type TEXT,
      enabled INTEGER,
      meta_json TEXT
    );
    CREATE TABLE IF NOT EXISTS evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      result_id INTEGER,
      label TEXT,
      value TEXT,
      source TEXT,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT,
      action TEXT,
      target TEXT,
      detail TEXT
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT,
      type TEXT,
      message TEXT,
      contact TEXT,
      status TEXT
    );
  `);
  return db;
}

// 敏感字段落盘脱敏：手机号 / 身份证号中间打码，内存中仍保留完整值。
function maskSensitive(obj) {
  if (Array.isArray(obj)) return obj.map(maskSensitive);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = maskSensitive(v);
    return out;
  }
  if (typeof obj === 'string') {
    // 手机号 138****8000
    if (/^1[3-9]\d{9}$/.test(obj)) return obj.slice(0, 3) + '****' + obj.slice(7);
    // 身份证 4405**********1234
    if (/^\d{17}[\dXx]$/.test(obj)) return obj.slice(0, 4) + '**********' + obj.slice(-4);
  }
  return obj;
}

function now() {
  return new Date().toISOString();
}

// 记录一次查询：任务 + 各源结果，返回 taskId
function recordScan(input, standard, profile, results) {
  const conn = ensureDb();
  const tx = conn.prepare('INSERT INTO tasks (input, created_at, standard_json, profile_json) VALUES (?,?,?,?)');
  const info = tx.run(String(input || ''), now(), JSON.stringify(standard || {}), JSON.stringify(maskSensitive(profile || {})));
  const taskId = Number(info.lastInsertRowid);

  const resStmt = conn.prepare('INSERT INTO results (task_id, source, valid, data_json, error, created_at) VALUES (?,?,?,?,?,?)');
  for (const r of results || []) {
    resStmt.run(
      taskId,
      String(r.source || ''),
      r.valid === false ? 0 : 1,
      JSON.stringify(maskSensitive(r.data || {})),
      r.error ? String(r.error) : null,
      now()
    );
  }
  return taskId;
}

// 历史查询列表，支持按输入关键字 / 来源 / 有效性 / 时间范围 / 标准档案关键字筛选
function listResults(filters) {
  filters = filters || {};
  const conn = ensureDb();
  const where = [];
  const params = [];
  if (filters.input) { where.push('t.input LIKE ?'); params.push('%' + filters.input + '%'); }
  if (filters.source) { where.push('r.source = ?'); params.push(filters.source); }
  if (filters.valid === true || filters.valid === 'true') { where.push('r.valid = 1'); }
  if (filters.valid === false || filters.valid === 'false') { where.push('r.valid = 0'); }
  if (filters.from) { where.push('t.created_at >= ?'); params.push(String(filters.from)); }
  if (filters.to) { where.push('t.created_at <= ?'); params.push(String(filters.to)); }
  if (filters.q) {
    where.push('(t.input LIKE ? OR t.standard_json LIKE ?)');
    params.push('%' + filters.q + '%', '%' + filters.q + '%');
  }
  const sql = `
    SELECT t.id, t.input, t.created_at, t.standard_json, r.id AS rid, r.source, r.valid, r.data_json, r.error
    FROM tasks t LEFT JOIN results r ON r.task_id = t.id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY t.id DESC LIMIT ?`;
  const limit = Math.min(parseInt(filters.limit, 10) || 100, 500);
  const rows = conn.prepare(sql).all(...params, limit);
  // 按任务聚合
  const byTask = new Map();
  for (const row of rows) {
    if (!byTask.has(row.id)) {
      byTask.set(row.id, { id: row.id, input: row.input, created_at: row.created_at, standard: JSON.parse(row.standard_json || '{}'), results: [] });
    }
    if (row.rid != null) {
      byTask.get(row.id).results.push({
        id: row.rid, source: row.source, valid: !!row.valid,
        data: JSON.parse(row.data_json || '{}'), error: row.error,
      });
    }
  }
  return Array.from(byTask.values());
}

function getTask(id) {
  const conn = ensureDb();
  const t = conn.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!t) return null;
  const results = conn.prepare('SELECT * FROM results WHERE task_id = ? ORDER BY id').all(id);
  return {
    id: t.id, input: t.input, created_at: t.created_at,
    standard: JSON.parse(t.standard_json || '{}'),
    profile: JSON.parse(t.profile_json || '{}'),
    results: results.map((r) => ({ source: r.source, valid: !!r.valid, data: JSON.parse(r.data_json || '{}'), error: r.error })),
  };
}

// 数据源登记（去重 upsert）
function upsertSource(name, type, enabled, meta) {
  const conn = ensureDb();
  conn.prepare(`INSERT INTO sources (name, type, enabled, meta_json) VALUES (?,?,?,?)
    ON CONFLICT(name) DO UPDATE SET type=excluded.type, enabled=excluded.enabled, meta_json=excluded.meta_json`)
    .run(String(name), String(type || ''), enabled ? 1 : 0, JSON.stringify(meta || {}));
}

function listSources() {
  return ensureDb().prepare('SELECT name, type, enabled, meta_json FROM sources ORDER BY name').all()
    .map((r) => ({ name: r.name, type: r.type, enabled: !!r.enabled, meta: JSON.parse(r.meta_json || '{}') }));
}

// 审计落盘（与 security 内存/文件日志互补，结构化可查询）
function recordAudit(action, target, detail) {
  ensureDb().prepare('INSERT INTO audit (ts, action, target, detail) VALUES (?,?,?,?)')
    .run(now(), String(action || ''), String(target || ''), detail ? JSON.stringify(detail) : null);
}

function listAudit(limit) {
  const n = Math.min(parseInt(limit, 10) || 200, 500);
  return ensureDb().prepare('SELECT ts, action, target, detail FROM audit ORDER BY id DESC LIMIT ?').all(n);
}

// 用户反馈落库（本地留存，不上传远端）
function addFeedback(entry) {
  const conn = ensureDb();
  const info = conn.prepare('INSERT INTO feedback (ts, type, message, contact, status) VALUES (?,?,?,?,?)')
    .run(now(), String(entry.type || 'feedback'), String(entry.message || ''),
      String(entry.contact || ''), String(entry.status || 'open'));
  return Number(info.lastInsertRowid);
}

function listFeedback(limit) {
  const n = Math.min(parseInt(limit, 10) || 200, 500);
  return ensureDb().prepare('SELECT id, ts, type, message, contact, status FROM feedback ORDER BY id DESC LIMIT ?').all(n);
}

// 导出全部记录为结构化 JSON（迁移 / 备份用）
function exportAll() {
  return {
    tasks: listResults({ limit: 500 }),
    sources: listSources(),
    exportedAt: now(),
  };
}

function close() {
  if (db) { try { db.close(); } catch (e) {} db = null; }
}

module.exports = {
  recordScan, listResults, getTask, upsertSource, listSources,
  recordAudit, listAudit, addFeedback, listFeedback,
  exportAll, close, maskSensitive, DB_FILE,
};
