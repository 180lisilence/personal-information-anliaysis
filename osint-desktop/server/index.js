'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const { buildProfile } = require('../src/core/profile');
const config = require('../src/core/config');
const tg = require('../src/core/telegram');
const mt = require('../src/core/mytelegram');
const net = require('../src/core/net');
const recon = require('../src/core/recon');
const breach = require('../src/core/breach');
const dict = require('../src/core/dict');
const autopwn = require('../src/core/autopwn');
const connect = require('../src/core/connect');
const discover = require('../src/core/discover');
const security = require('../src/core/security');
const pythonenv = require('../src/core/pythonenv');
const db = require('../src/core/db');
const report = require('../src/core/report');
const graph = require('../src/core/graph');
const diagnose = require('../src/core/diagnose');
const logger = require('../src/core/logger');
const jobs = require('../src/core/jobs');
const version = require('../src/core/version');
const { dedupeResults } = require('../src/core/aggregate');

const app = express();
app.use(express.json({ limit: '1mb' }));
// 本地接口安全收口：拒绝跨站浏览器调用
app.use(security.corsSafe);
// 可选本地令牌闸门：开启 requireToken 后校验 X-Local-Token
app.use(security.authToken);
app.use(express.static(path.join(__dirname, '..', 'renderer')));

// 动态加载 scanners 目录下所有插件
const scanners = [];
function loadScanners() {
  const dir = path.join(__dirname, '..', 'src', 'scanners');
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js') || f === 'base.js') continue;
    try {
      const Mod = require(path.join(dir, f));
      const inst = new Mod();
      scanners.push(inst);
      console.log('[scanner] loaded:', inst.name);
    } catch (e) {
      console.error('[scanner] failed to load', f, e.message);
    }
  }
}
loadScanners();
// 登记已加载扫描器到数据源表
for (const s of scanners) {
  try { db.upsertSource(s.name, 'scanner', true, {}); } catch (e) { /* ignore */ }
}
// 按 config.proxy 给全局 fetch 装上代理（境外源必需）
net.applyProxy();

// 标准化单源结果：挂载有效性、错误分类、可读原因与采集时间。
function normalizeResult(source, raw) {
  const r = raw || {};
  const err = r.error || null;
  const classified = err ? diagnose.classify(err) : { code: '', reason: '' };
  return {
    source: r.source || source,
    valid: err ? false : true,
    data: r.data || null,
    error: err,
    errorCode: classified.code || undefined,
    reason: classified.reason || undefined,
    collectedAt: new Date().toISOString(),
  };
}

// 扫描编排：按可匹配插件逐个执行，支持任务进度、取消与重试。
async function executeScan(input) {
  const job = jobs.create('scan', { input });
  const matched = scanners.filter((s) => s.canHandle(input));
  job.total = matched.length;
  const rawResults = [];

  for (const s of matched) {
    if (job.stopped) break;
    job.current = s.name;
    let raw;
    try {
      raw = await s.scan(input);
    } catch (e) {
      raw = { source: s.name, error: e.message };
    }
    rawResults.push(raw);
    job.done++;
    jobs.log(job, 'scan', s.name);
  }

  const results = dedupeResults(
    rawResults.map((r, i) => normalizeResult((matched[i] && matched[i].name) || '', r))
  );

  // 简单聚合：把各源 data 合并成画像。
  // 注意：custom-auth 返回的是 { 目标名: {status, fields:{姓名:..,住址:..}} } 这种嵌套结构，
  // 直接 Object.assign 会把字段埋在两层里面，buildProfile 的别名匹配找不到，
  // 结果就是"抓到了但档案里全是 null"。这里必须把 fields 摊平到顶层。
  const attributes = {};
  const flat = (obj, depth) => {
    for (const [k, v] of Object.entries(obj || {})) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        if (v.fields && typeof v.fields === 'object') {
          Object.assign(attributes, v.fields);       // custom-auth：{目标名:{status,fields}}
          if (v.status !== undefined) attributes['__' + k + '__status'] = v.status;
        } else if ((depth || 0) < 3) {
          flat(v, (depth || 0) + 1);                 // 其他嵌套：继续往下摊
        } else {
          attributes[k] = v;
        }
      } else {
        attributes[k] = v;
      }
    }
  };
  results.forEach((r) => {
    if (r && r.data && typeof r.data === 'object') flat(r.data);
  });

  const standard = buildProfile(attributes, input);

  // 持久化到 SQLite（结果落盘脱敏）
  let taskId = null;
  try { taskId = db.recordScan(input, standard, attributes, results); } catch (e) { /* 持久化失败不阻断查询 */ }

  const payload = {
    input,
    scannedAt: new Date().toISOString(),
    count: results.length,
    results,
    profile: attributes,
    standard,
    taskId,
  };
  jobs.finish(job, payload);
  return { jobId: job.id, ...payload };
}

app.post('/api/scan', async (req, res) => {
  const input = (req.body && req.body.input ? req.body.input : '').trim();
  if (!input) return res.status(400).json({ error: 'empty input' });
  try {
    res.json(await executeScan(input));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 批量：逐条补全信息，每条附来源列表与采集时间
async function executeBatch(items) {
  const job = jobs.create('batch', { items });
  const clean = [];
  for (const raw of items) {
    const input = String(raw || '').trim();
    if (input) clean.push(input);
  }
  job.total = clean.length;
  const results = [];

  for (const input of clean) {
    if (job.stopped) break;
    job.current = input;
    const attributes = {};
    const sources = [];
    for (const s of scanners) {
      if (!s.canHandle(input)) continue;
      try {
        const r = await s.scan(input);
        if (r && r.data && typeof r.data === 'object') Object.assign(attributes, r.data);
        sources.push((r && r.source) || s.name);
      } catch (e) {
        sources.push(s.name + ':失败');
      }
    }
    results.push({
      input,
      profile: attributes,
      standard: buildProfile(attributes, input),
      sources,
      collectedAt: new Date().toISOString(),
    });
    job.done++;
  }

  const payload = { count: results.length, results };
  jobs.finish(job, payload);
  return { jobId: job.id, ...payload };
}

app.post('/api/batch', async (req, res) => {
  const items = (req.body && req.body.items ? req.body.items : []);
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'items 为空' });
  }
  try {
    res.json(await executeBatch(items));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- 配置（运行时可改，写入 userData/config.json） ----------
app.get('/api/config', (req, res) => {
  res.json({ config, userFile: config.__userFile });
});

app.post('/api/config', (req, res) => {
  try {
    const patch = req.body && req.body.config ? req.body.config : req.body;
    const ok = config.__update(patch || {});
    const proxy = net.applyProxy(); // 代理改了立刻热生效
    res.json({ ok, userFile: config.__userFile, proxy, config });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- 自动发现：用户不用提供任何网址，应用自己去找 ----------
app.post('/api/discover/start', async (req, res) => {
  try {
    const id = discover.start(req.body || {});
    res.json({ ok: true, jobId: id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/discover/status', (req, res) => {
  const st = discover.status(String(req.query.id || req.query.jobId || ''));
  if (!st) return res.status(404).json({ error: '任务不存在' });
  res.json({ ok: true, ...st });
});

app.post('/api/discover/stop', (req, res) => {
  const id = (req.body && (req.body.id || req.body.jobId)) || req.query.id;
  res.json({ ok: discover.stop(String(id || '')) });
});

// ---------- 一步式接入（给个网址，自动攻破并接成数据源）— 高风险，纳入实验/授权模式 ----------
app.post('/api/quick/connect', security.requireExperimental, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.url && !b.baseUrl) return res.status(400).json({ error: '缺少 url' });
    const logs = [];
    const out = await connect.connect(b, (stage, msg, level) => logs.push({ stage, msg, level: level || 'info' }));
    res.json({ ok: true, log: logs, ...out });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 已接入的查档站列表 / 删除 / 启停
app.get('/api/quick/targets', (req, res) => {
  const list = (config.targets || []).map((t, i) => ({
    i, name: t.name, url: t.url, type: t.type, enabled: !!t.enabled, method: t.method,
    body: t.body, extractKeys: Object.keys(t.extract || {}),
  }));
  res.json({ ok: true, targets: list });
});

app.post('/api/quick/targets/set', (req, res) => {
  const b = req.body || {};
  const i = parseInt(b.i, 10);
  if (!config.targets || !config.targets[i]) return res.status(404).json({ error: '索引不存在' });
  if (b.enabled !== undefined) config.targets[i].enabled = !!b.enabled;
  if (b.name) config.targets[i].name = String(b.name);
  if (b.body !== undefined) config.targets[i].body = b.body;
  if (b.headers) config.targets[i].headers = Object.assign({}, config.targets[i].headers || {}, b.headers);
  if (b.extract) config.targets[i].extract = b.extract;
  if (config.__save) config.__save();
  res.json({ ok: true, target: config.targets[i] });
});

app.post('/api/quick/targets/remove', (req, res) => {
  const b = req.body || {};
  const i = parseInt(b.i, 10);
  if (!config.targets || !config.targets[i]) return res.status(404).json({ error: '索引不存在' });
  const [gone] = config.targets.splice(i, 1);
  if (config.__save) config.__save();
  res.json({ ok: true, removed: gone && gone.name });
});

// 用某个已接入的源试查一次（验证能不能真出数据）
app.post('/api/quick/test', async (req, res) => {
  try {
    const b = req.body || {};
    const i = parseInt(b.i, 10);
    const input = String(b.input || '').trim();
    if (!config.targets || !config.targets[i]) return res.status(404).json({ error: '索引不存在' });
    if (!input) return res.status(400).json({ error: '缺少 input' });
    const t = config.targets[i];
    const url = String(t.url || '').replace(/\{input\}/g, encodeURIComponent(input));
    const headers = Object.assign({ 'User-Agent': config.userAgent || 'Mozilla/5.0' }, t.headers || {});
    let body = null;
    if (t.body != null) {
      body = typeof t.body === 'string'
        ? t.body.replace(/\{input\}/g, encodeURIComponent(input))
        : JSON.stringify(t.body).replace(/\{input\}/g, encodeURIComponent(input));
    }
    const r = await breach.directCall({
      url, method: t.method || 'GET', headers, body, timeout: t.timeout || 20000,
    });
    const fields = {};
    for (const [k, rule] of Object.entries(t.extract || {})) {
      // eslint-disable-next-line global-require
      const { extractValue } = require('../src/scanners/custom-auth');
      fields[k] = extractValue(r.body, rule);
    }
    res.json({ ok: true, status: r.status, ms: r.ms, length: r.length, fields, raw: String(r.body || '').slice(0, 1500) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 代理：自动检测系统代理 + 连通性自检
app.get('/api/net/detect', async (req, res) => {
  try {
    const d = net.detectSystemProxy();
    res.json({ ok: true, ...d, current: net.currentProxy(), applied: !!net.currentProxy() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/net/check', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await net.checkReachability(b.url);
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/net/status', (req, res) => {
  res.json({ proxy: net.currentProxy(), hasUndici: net.hasUndici(), mtproxy: (config.telegram && config.telegram.mtproxy) || null });
});

app.post('/api/config/reset', (req, res) => {
  config.__reset();
  res.json({ ok: true, config });
});

// ---------- my.telegram.org 凭据申请（自动拿 apiId / apiHash） ----------
app.get('/api/my/status', (req, res) => {
  res.json({
    proxy: config.proxy || (process.env.HTTPS_PROXY || ''),
    origin: mt.ORIGIN,
  });
});

app.get('/api/my/probe', async (req, res) => {
  const r = await mt.probeProxy();
  res.json(r);
});

app.post('/api/my/send-code', async (req, res) => {
  try {
    const r = await mt.sendCode((req.body || {}).phoneNumber);
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/my/verify', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await mt.obtain({
      phoneNumber: b.phoneNumber,
      randomHash: b.randomHash,
      code: b.code,
      appTitle: b.appTitle || 'OSINT Desktop',
      appShortname: b.appShortname || 'osintapp',
      appPlatform: b.appPlatform || 'desktop',
      appUrl: b.appUrl || '',
      appDesc: b.appDesc || '',
    });
    if (r.apiId && r.apiHash) {
      config.__update({ telegram: { apiId: String(r.apiId), apiHash: String(r.apiHash) } });
    }
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/my/apps', async (req, res) => {
  try {
    const r = await mt.listApps();
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- Telegram（MTProto） ----------
app.get('/api/tg/status', (req, res) => {
  const t = config.telegram || {};
  res.json({
    available: tg.isAvailable(),
    enabled: !!t.enabled,
    hasApi: !!t.apiId && !!t.apiHash,
    hasSession: !!t.sessionString,
    waitMs: t.waitMs,
    bots: (t.bots || []).map((b) => ({ name: b.name, enabled: !!b.enabled, type: b.type, target: b.target })),
  });
});

app.post('/api/tg/send-code', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await tg.startLogin({
      apiId: b.apiId || (config.telegram && config.telegram.apiId),
      apiHash: b.apiHash || (config.telegram && config.telegram.apiHash),
      phoneNumber: b.phoneNumber,
    });
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/tg/sign-in', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await tg.completeLogin({ code: b.code, password: b.password });
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/tg/cancel', (req, res) => {
  tg.cancelLogin();
  res.json({ ok: true });
});

app.post('/api/tg/discover', async (req, res) => {
  try {
    const b = req.body || {};
    const items = await tg.discover({ keyword: b.keyword, limit: b.limit });
    res.json({ count: items.length, items });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/tg/dialogs', async (req, res) => {
  try {
    const items = await tg.myDialogs({ limit: req.query.limit });
    res.json({ count: items.length, items });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/tg/probe', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await tg.probe(b);
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- 后台突破（社工库/查档服务后台 → 接管机器人 / 直调查询接口） ----------
// 高风险能力：默认关闭，需开启实验/授权模式
app.use('/api/offsec', security.requireExperimental);

app.post('/api/offsec/recon', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await recon.recon(b.url || b.target, {
      subdomains: b.subdomains !== false,
      paths: b.paths,
      concurrency: b.concurrency,
    });
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/offsec/brute', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await breach.bruteLogin({
      url: b.url, usernames: b.usernames, passwords: b.passwords,
      stopOnFirst: b.stopOnFirst !== false, contentType: b.contentType,
      cookie: b.cookie, hidden: b.hidden, extra: b.extra, timeout: b.timeout,
    });
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/offsec/sqli', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await breach.sqliLogin({
      url: b.url, usernames: b.usernames, payloads: b.payloads,
      contentType: b.contentType, cookie: b.cookie, hidden: b.hidden, extra: b.extra,
    });
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/offsec/tokens', async (req, res) => {
  try {
    const b = req.body || {};
    let text = b.text || '';
    if (!text && b.url) {
      const r = await recon.httpProbe(b.url.startsWith('http') ? b.url : 'http://' + b.url, 15000);
      text = r.body || '';
    }
    const tokens = breach.extractBotTokens(text);
    res.json({ ok: true, tokens });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/offsec/bot', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await breach.botApi(b.token, b.method || 'getMe', b.params);
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/offsec/call', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await breach.directCall(b);
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/offsec/loot', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await breach.loot(b);
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 一键链条：找源 → 抠官网 → 侦察 → 破登录 → 扫荡 → 接管 → 出 target
app.post('/api/offsec/autopwn', async (req, res) => {
  try {
    const b = req.body || {};
    const id = autopwn.start(b);
    res.json({ ok: true, jobId: id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/offsec/autopwn/status', (req, res) => {
  const id = req.query.id || req.query.jobId;
  const st = autopwn.status(String(id || ''));
  if (!st) return res.status(404).json({ error: '任务不存在: ' + id });
  res.json({ ok: true, ...st });
});

app.post('/api/offsec/autopwn/stop', (req, res) => {
  const id = (req.body && (req.body.id || req.body.jobId)) || req.query.id;
  res.json({ ok: autopwn.stop(String(id || '')) });
});

// 把扫到的接口导入为数据源
app.post('/api/offsec/import', (req, res) => {
  try {
    const b = req.body || {};
    const added = autopwn.importTargets(b.apis || [], b);
    res.json({ ok: true, added });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/offsec/dict', (req, res) => {
  res.json({
    adminPaths: dict.ADMIN_PATHS.length,
    exposedPaths: dict.EXPOSED_PATHS.length,
    passwords: dict.WEAK_PASSWORDS.length,
    users: dict.COMMON_USERS.length,
    sqli: dict.SQLI_PAYLOADS.length,
    queryApis: dict.QUERY_API_PATHS.length,
  });
});

// 审计日志（高风险动作留痕）
app.get('/api/audit', (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 200;
  res.json({ ok: true, items: security.readAudit(limit) });
});

// 安全状态自检
// ---------- 历史记录（SQLite 持久化） ----------
app.get('/api/history', (req, res) => {
  res.json({ ok: true, items: db.listResults(req.query || {}) });
});

app.get('/api/history/export', (req, res) => {
  res.json({ ok: true, data: db.exportAll() });
});

app.get('/api/history/:id', (req, res) => {
  const t = db.getTask(parseInt(req.params.id, 10));
  if (!t) return res.status(404).json({ error: '记录不存在' });
  res.json({ ok: true, item: t });
});

// ---------- 报告 / 图谱 / 时间线 ----------
function buildReportPayload(body) {
  return {
    standard: body.standard || {},
    profile: body.profile || {},
    results: body.results || [],
    meta: { input: body.input || '' },
  };
}

app.post('/api/report/markdown', (req, res) => {
  const p = buildReportPayload(req.body || {});
  res.json({ ok: true, markdown: report.buildMarkdown(p.standard, p.profile, p.results, p.meta) });
});

app.get('/api/report/:id', (req, res) => {
  const t = db.getTask(parseInt(req.params.id, 10));
  if (!t) return res.status(404).json({ error: '记录不存在' });
  const markdown = report.buildMarkdown(t.standard, t.profile, t.results, { input: t.input });
  res.json({ ok: true, markdown, task: t });
});

app.post('/api/graph', (req, res) => {
  const b = req.body || {};
  res.json({ ok: true, graph: graph.buildGraph(b.standard, b.results) });
});

app.post('/api/timeline', (req, res) => {
  const b = req.body || {};
  res.json({ ok: true, timeline: graph.buildTimeline(b.standard, b.results) });
});

// 数据源健康检查
app.get('/api/scanners/health', async (req, res) => {
  const items = [];
  for (const s of scanners) {
    let health = { ok: true, reason: '' };
    try { health = await s.healthCheck(); } catch (e) { health = { ok: false, reason: e.message }; }
    items.push({ name: s.name, meta: s.meta || {}, health });
  }
  res.json({ ok: true, items });
});

// Python 可选依赖环境检测与诊断
app.get('/api/env/python', (req, res) => {
  res.json({ ok: true, env: pythonenv.detect() });
});

app.get('/api/security', (req, res) => {
  res.json({
    ok: true,
    loopbackOnly: !!(config.security && config.security.loopbackOnly),
    experimentalMode: security.isExperimentalEnabled(),
    requireToken: !!(config.security && config.security.requireToken),
    auditEnabled: !!(config.audit && config.audit.enabled),
  });
});

// ---------- 运行日志与指标 ----------
app.get('/api/logs', (req, res) => {
  res.json({ ok: true, items: logger.read(parseInt(req.query.limit, 10) || 500) });
});

app.get('/api/logs/export', (req, res) => {
  const lines = logger.read(5000);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(lines.map((l) => JSON.stringify(l)).join('\n'));
});

app.post('/api/logs/clear', (req, res) => {
  logger.clear();
  res.json({ ok: true });
});

app.get('/api/metrics', (req, res) => {
  const mem = process.memoryUsage();
  let counts = { tasks: 0, results: 0, sources: 0 };
  try {
    counts.tasks = db.listResults({ limit: 500 }).length;
    counts.sources = db.listSources().length;
  } catch (e) { /* ignore */ }
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    node: process.version,
    memory: {
      rssMB: +(mem.rss / 1048576).toFixed(2),
      heapUsedMB: +(mem.heapUsed / 1048576).toFixed(2),
      heapTotalMB: +(mem.heapTotal / 1048576).toFixed(2),
    },
    data: counts,
  });
});

app.get('/api/health', (req, res) => res.json({ ok: true, scanners: scanners.map((s) => s.name) }));

// ---------- 任务中心：进度 / 状态 / 取消 / 重试 ----------
app.get('/api/tasks', (req, res) => {
  res.json({ ok: true, items: jobs.list(parseInt(req.query.limit, 10) || 20) });
});

app.get('/api/tasks/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: '任务不存在' });
  res.json({ ok: true, ...jobs.snapshot(job) });
});

app.post('/api/tasks/:id/stop', (req, res) => {
  res.json({ ok: jobs.stop(req.params.id) });
});

app.post('/api/tasks/:id/retry', async (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: '任务不存在' });
  try {
    if (job.type === 'scan') {
      res.json(await executeScan(job.payload.input));
    } else if (job.type === 'batch') {
      res.json(await executeBatch(job.payload.items || []));
    } else {
      res.status(400).json({ error: '该任务类型不支持重试' });
    }
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- 版本更新检查（离线框架，可选远端清单） ----------
app.get('/api/version/check', async (req, res) => {
  const url = String(req.query.url || (config.update && config.update.checkUrl) || '');
  res.json({ ok: true, ...(await version.check(url)) });
});

// ---------- 用户反馈（本地落库，不上传远端） ----------
app.post('/api/feedback', (req, res) => {
  const b = req.body || {};
  const message = String(b.message || '').trim();
  if (!message) return res.status(400).json({ error: '反馈内容为空' });
  try {
    const id = db.addFeedback({ type: b.type || 'feedback', message, contact: b.contact || '' });
    logger.info('feedback', { id, type: b.type || 'feedback' });
    res.json({ ok: true, id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/feedback', (req, res) => {
  res.json({ ok: true, items: db.listFeedback(parseInt(req.query.limit, 10) || 200) });
});

// 前端 / 渲染进程错误上报：写入本地日志，不携带敏感凭据
app.post('/api/logs', (req, res) => {
  const b = req.body || {};
  const level = ['INFO', 'WARN', 'ERROR'].includes(String(b.level || '').toUpperCase())
    ? String(b.level).toUpperCase() : 'INFO';
  const msg = String(b.msg || '');
  if (level === 'ERROR') logger.error(msg, b.meta);
  else if (level === 'WARN') logger.warn(msg, b.meta);
  else logger.info(msg, b.meta);
  res.json({ ok: true });
});

let serverInstance = null;
function start() {
  if (serverInstance) return;
  const PORT = (config.server && config.server.port) || 3999;
  // 仅绑定回环地址，不对外网 / 局域网暴露
  const HOST = '127.0.0.1';
  serverInstance = app.listen(PORT, HOST, () => {
    console.log('[server] listening on http://' + HOST + ':' + PORT);
  });
}
function stop() {
  if (serverInstance) {
    serverInstance.close();
    serverInstance = null;
  }
}

function getPort() {
  return (config.server && config.server.port) || 3999;
}

// 直接以 `node server/index.js`（或 npm run server）运行时自动监听；
// 被 Electron 主进程 require 时不重复启动（start() 内部有单例保护）。
if (require.main === module) {
  start();
}

module.exports = { app, getPort, start, stop };
