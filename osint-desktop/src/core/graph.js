'use strict';

// 轻量关系图谱与时间线：从标准档案 + 各源结果派生节点 / 边 / 事件。
// 不引入图谱引擎，前端以列表或简单力导图渲染即可。
// 每个节点 / 边保留 source（来源）与 evidence（字段、取值），支撑证据链追溯。

function buildGraph(standard, results) {
  standard = standard || {};
  results = results || [];
  const nodes = [];
  const edges = [];
  const seen = new Set();

  function addNode(id, type, label, source, evidence) {
    if (seen.has(id)) return;
    seen.add(id);
    nodes.push({ id, type, label: label || id, source: source || null, evidence: evidence || null });
  }

  const personId = 'person';
  addNode(personId, 'person', standard.name || '目标', null, null);

  const attach = (nodeId, type, label, source, evidence) => {
    addNode(nodeId, type, label, source, evidence);
    edges.push({ from: personId, to: nodeId, label: type, source: source || null });
  };

  if (standard.phone) attach('phone:' + standard.phone, 'phone', standard.phone, null, { field: 'phone', value: standard.phone });
  if (standard.idcard) attach('idcard:' + standard.idcard, 'idcard', standard.idcard, null, { field: 'idcard', value: standard.idcard });
  if (standard.address) attach('address:' + standard.address, 'address', standard.address, null, { field: 'address', value: standard.address });

  // 从结果数据中提取邮箱 / 用户名，并记录出处
  for (const r of results) {
    const data = r.data || {};
    const source = r.source || null;
    for (const [k, v] of Object.entries(data)) {
      const s = typeof v === 'string' ? v : JSON.stringify(v || '');
      const emails = s.match(/[^\s@]+@[^\s@]+\.[^\s@]+/g) || [];
      emails.forEach((em) => attach('email:' + em, 'email', em, source, { field: k, value: em }));
      const names = s.match(/@[A-Za-z0-9._-]{2,30}/g) || [];
      names.forEach((n) => attach('username:' + n, 'username', n, source, { field: k, value: n }));
    }
    // 人 → 数据源
    const sid = 'source:' + source;
    addNode(sid, 'source', source, source, null);
    edges.push({ from: personId, to: sid, label: '查询', source });
  }

  return { nodes, edges };
}

function parseBirthFromIdcard(idcard) {
  if (!/^\d{17}[\dXx]$/.test(idcard)) return null;
  const y = idcard.slice(6, 10);
  const m = idcard.slice(10, 12);
  const d = idcard.slice(12, 14);
  return `${y}-${m}-${d}`;
}

function buildTimeline(standard, results) {
  const events = [];
  if (standard && standard.idcard) {
    const birth = parseBirthFromIdcard(standard.idcard);
    if (birth) events.push({ time: birth, type: 'birth', label: '出生日期', source: '身份证解析' });
  }
  for (const r of results || []) {
    events.push({
      time: r.collectedAt || new Date().toISOString(),
      type: 'collect',
      label: '经 ' + (r.source || '未知来源') + ' 采集到结果',
      source: r.source,
      evidence: r.error ? { error: r.error } : { fields: Object.keys(r.data || {}) },
    });
  }
  events.sort((a, b) => String(a.time).localeCompare(String(b.time)));
  return { events };
}

module.exports = { buildGraph, buildTimeline, parseBirthFromIdcard };
