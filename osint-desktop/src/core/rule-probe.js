'use strict';

// 规则化站点探测引擎：把 Sherlock / WhatsMyName / Blackbird 三套开源站点规则
// 归一化成统一结构，在本地受控并发池里直接发起 HTTP 探测，不依赖 Python / Go 运行时。
// 规则文件位于 third_party/ 下；缺失时各加载器返回空数组，调用方优雅降级。

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const TP = path.join(__dirname, '..', '..', 'third_party');
const DEFAULT_TIMEOUT = 12000;
const DEFAULT_CONCURRENCY = 8;

function readJsonSafe(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input).trim().toLowerCase()).digest('hex');
}

const NSFW_DOMAIN_RE = /xvideos|youporn|pornhub|redtube|brazzers|chaturbate|stripchat|adult|nsfw|porn|xxx|erome|xnxx|xhamster|bongacams|livejasmin|nudostar|eroprofile|cam4/i;

function isNsfw(cat, url) {
  if (/nsfw|xx NSFW|adult|porn/i.test(String(cat || ''))) return true;
  return NSFW_DOMAIN_RE.test(String(url || ''));
}

function shouldExcludeNsfw() {
  return !!(config.dataSources && config.dataSources.excludeNsfw !== false);
}

// ---------- 归一化规则 ----------

function normCommon(rule) {
  return {
    source: rule.source,
    name: rule.name,
    category: rule.cat || '',
    method: (rule.method || 'GET').toUpperCase(),
    urlTemplate: rule.urlTemplate || '',
    body: rule.body || null,
    headers: rule.headers || {},
    expect: rule.expect || { code: 200, strings: [] },
    miss: rule.miss || { code: 404, strings: [] },
    inputOp: rule.inputOp || null,
    nsfw: !!rule.nsfw,
  };
}

// Sherlock: { url, urlMain, errorType, errorMsg:[], regexCheck, username_claimed }
function loadSherlockRules() {
  const file = path.join(TP, 'sherlock', 'sherlock_project', 'resources', 'data.json');
  const j = readJsonSafe(file);
  if (!j) return [];
  const out = [];
  for (const [name, r] of Object.entries(j)) {
    if (!r || typeof r !== 'object' || !r.url) continue;
    const errorType = r.errorType || 'status_code';
    const errorMsgs = Array.isArray(r.errorMsg) ? r.errorMsg : [];
    out.push(normCommon({
      source: 'sherlock',
      name,
      cat: 'social',
      method: 'GET',
      urlTemplate: r.url,
      headers: {},
      expect: { code: 200, strings: [] },
      miss: { code: errorType === 'status_code' ? 404 : -1, strings: errorMsgs },
      inputOp: null,
      nsfw: isNsfw('social', r.url),
      // 引擎内部保留 Sherlock 判定类型
      sherlockErrorType: errorType,
      regexCheck: r.regexCheck || null,
    }));
  }
  return filterNsfw(out);
}

// WMN / Blackbird email-data 共用结构：
// { name, uri_check, method, headers, data, e_code, e_string, m_string, m_code, cat, input_operation }
function fromWmnLike(entry, source) {
  if (!entry || !entry.uri_check) return null;
  const expectStr = entry.e_string ? [entry.e_string] : [];
  const missStr = entry.m_string ? [entry.m_string] : [];
  return normCommon({
    source,
    name: entry.name || '',
    cat: entry.cat || '',
    method: (entry.method || 'GET').toUpperCase(),
    urlTemplate: entry.uri_check,
    body: entry.data || null,
    headers: entry.headers || {},
    expect: { code: entry.e_code || 200, strings: expectStr },
    miss: { code: entry.m_code || 404, strings: missStr },
    inputOp: entry.input_operation || null,
    nsfw: isNsfw(entry.cat, entry.uri_check),
  });
}

function loadWmnRules() {
  const file = path.join(TP, 'whatsmyname', 'wmn-data.json');
  const j = readJsonSafe(file);
  if (!j || !Array.isArray(j.sites)) return [];
  const out = j.sites.map((s) => fromWmnLike(s, 'whatsmyname')).filter(Boolean);
  return filterNsfw(out);
}

function loadBlackbirdEmailRules() {
  const file = path.join(TP, 'blackbird', 'data', 'email-data.json');
  const j = readJsonSafe(file);
  if (!j || !Array.isArray(j.sites)) return [];
  const out = j.sites.map((s) => fromWmnLike(s, 'blackbird')).filter(Boolean);
  return filterNsfw(out);
}

function filterNsfw(rules) {
  if (!shouldExcludeNsfw()) return rules;
  return rules.filter((r) => !r.nsfw);
}

// ---------- 请求构造 ----------

function applyTemplate(template, target) {
  if (template == null) return template;
  return String(template)
    .replace(/\{account\}/g, encodeURIComponent(target))
    .replace(/\{username\}/g, encodeURIComponent(target))
    .replace(/\{\}/g, encodeURIComponent(target))
    .replace(/\{input\}/g, encodeURIComponent(target));
}

function applyBodyTemplate(body, target) {
  if (body == null) return body;
  return String(body)
    .replace(/\{account\}/g, target)
    .replace(/\{email\}/g, target)
    .replace(/\{input\}/g, target)
    .replace(/\{\}/g, target);
}

function buildRequest(rule, target) {
  const url = applyTemplate(rule.urlTemplate, target);
  const headers = Object.assign({ 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' }, rule.headers || {});

  let body = null;
  if (rule.method === 'POST') {
    const raw = applyBodyTemplate(rule.body, target);
    if (raw != null) {
      const ct = String(headers['Content-Type'] || headers['content-type'] || '');
      const looksForm = !/^\s*[{[]/.test(raw) && /=/.test(raw) && /[&=]/.test(raw);
      if (/json/i.test(ct)) {
        headers['Content-Type'] = 'application/json';
        body = raw;
      } else if (/x-www-form-urlencoded/i.test(ct) || looksForm) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        body = raw;
      } else {
        // 默认按 JSON body 透传
        headers['Content-Type'] = 'application/json';
        body = raw;
      }
    }
  }
  return { url, headers, body };
}

function matchesMiss(rule, status, text) {
  if (rule.miss && rule.miss.code > 0 && status === rule.miss.code) return true;
  if (rule.miss && Array.isArray(rule.miss.strings) && rule.miss.strings.length) {
    return rule.miss.strings.some((s) => s && text.includes(s));
  }
  return false;
}

function matchesExpect(rule, status, text) {
  if (rule.expect.code > 0 && status !== rule.expect.code) return false;
  if (rule.expect.strings && rule.expect.strings.length) {
    return rule.expect.strings.some((s) => s && text.includes(s));
  }
  return true;
}

// 单站探测：返回 { found, url, status, reason, detail? }
async function probeOne(rule, target, opts) {
  const timeout = (opts && opts.timeout) || DEFAULT_TIMEOUT;
  let probeTarget = target;
  if (rule.inputOp === 'hash-sha256') probeTarget = sha256Hex(target);

  const req = buildRequest(rule, probeTarget);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const resp = await fetch(req.url, {
      method: rule.method,
      headers: req.headers,
      body: req.body,
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const text = await resp.text();
    const status = resp.status;

    // Sherlock message 类型：正文包含 errorMsg 即缺失
    if (rule.sherlockErrorType === 'message') {
      const missing = (rule.miss.strings || []).some((s) => s && text.includes(s));
      return { found: !missing, url: req.url, status, reason: missing ? 'missing' : 'found' };
    }

    if (matchesMiss(rule, status, text)) {
      return { found: false, url: req.url, status, reason: 'missing' };
    }
    if (matchesExpect(rule, status, text)) {
      return { found: true, url: req.url, status, reason: 'found' };
    }
    return { found: false, url: req.url, status, reason: 'undetermined' };
  } catch (e) {
    return { found: false, url: req.url, status: 0, reason: 'error', error: e.message };
  } finally {
    clearTimeout(timer);
  }
}

// 受控并发批量探测；onProgress(done, total) 可选回调
async function probeAll(rules, target, opts) {
  const concurrency = (opts && opts.concurrency) || DEFAULT_CONCURRENCY;
  const results = [];
  let index = 0;
  let done = 0;
  const total = rules.length;
  const onProgress = (opts && opts.onProgress) || null;

  async function worker() {
    while (index < rules.length) {
      const i = index++;
      const rule = rules[i];
      const r = await probeOne(rule, target, opts);
      results.push({ source: rule.source, name: rule.name, category: rule.category, ...r });
      done++;
      if (onProgress) onProgress(done, total);
    }
  }

  const workers = [];
  for (let w = 0; w < Math.min(concurrency, total); w++) workers.push(worker());
  await Promise.all(workers);
  return results;
}

async function probeRules(kind, target, opts) {
  let rules;
  if (kind === 'sherlock') rules = loadSherlockRules();
  else if (kind === 'whatsmyname') rules = loadWmnRules();
  else if (kind === 'blackbird-email') rules = loadBlackbirdEmailRules();
  else rules = [];

  const results = await probeAll(rules, target, opts || {});
  const found = results.filter((r) => r.found);
  return {
    total: rules.length,
    probed: results.length,
    found: found.length,
    hits: found,
    all: results,
  };
}

module.exports = {
  loadSherlockRules,
  loadWmnRules,
  loadBlackbirdEmailRules,
  probeOne,
  probeAll,
  probeRules,
  sha256Hex,
  buildRequest,
  matchesExpect,
  matchesMiss,
  applyTemplate,
};
