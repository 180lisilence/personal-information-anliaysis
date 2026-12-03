'use strict';

// 人物档案报告生成：Markdown（优先），结构化字段 + 来源证据 + 采集时间。

function escapeMd(s) {
  return String(s == null ? '' : s).replace(/([\\`*_{}[\]()#+\-.!|])/g, '\\$1');
}

// 标准字段别名（与 profile.js 默认映射保持一致）
const FIELD_ALIASES = {
  name: ['姓名', '名字', 'name', 'realName', 'real_name', 'userName'],
  address: ['住址', '地址', '户籍地址', '生活住址', '详细地址', 'address', 'addr', 'domicile'],
  phone: ['电话', '手机号', '手机', '电话号', 'phone', 'mobile', 'tel'],
  idcard: ['身份证', '身份证号', '证件号', 'idcard', 'idCard', 'idNo', 'id_number'],
};

// 反查某个标准字段由哪些数据源提供
function sourcesForField(field, results) {
  const aliases = FIELD_ALIASES[field] || [];
  const out = [];
  for (const r of results || []) {
    const data = r.data || {};
    const hit = Object.keys(data).some((k) =>
      aliases.some((a) => k.toLowerCase().includes(a.toLowerCase())));
    if (hit) out.push(r.source || '未知来源');
  }
  return [...new Set(out)];
}

// 由标准档案 + 各源结果生成 Markdown 文本
function buildMarkdown(standard, profile, results, meta) {
  standard = standard || {};
  results = results || [];
  meta = meta || {};

  const lines = [];
  lines.push('# 人物档案报告');
  lines.push('');
  lines.push('- 生成时间：' + new Date().toISOString());
  if (meta.input) lines.push('- 查询输入：`' + escapeMd(meta.input) + '`');
  lines.push('');

  lines.push('## 基本信息');
  lines.push('');
  lines.push('| 字段 | 值 | 来源证据 |');
  lines.push('|---|---|---|');
  const fieldRows = [
    ['姓名', 'name', standard.name],
    ['住址', 'address', standard.address],
    ['电话', 'phone', standard.phone],
    ['身份证', 'idcard', standard.idcard],
  ];
  for (const [label, field, value] of fieldRows) {
    const srcs = value ? sourcesForField(field, results) : [];
    lines.push('| ' + label + ' | ' + (value || '—') + ' | ' + (srcs.length ? escapeMd(srcs.join('、')) : '—') + ' |');
  }
  lines.push('');

  lines.push('## 数据源结果');
  lines.push('');
  for (const r of results) {
    lines.push('### ' + escapeMd(r.source || '未知来源'));
    if (r.error) {
      lines.push('- 状态：失败（' + escapeMd(r.error) + '）');
      if (r.reason) lines.push('- 原因分类：' + escapeMd(r.reason));
    } else {
      const data = r.data || {};
      const entries = Object.entries(data).slice(0, 20);
      if (entries.length === 0) lines.push('- 无结构化结果');
      for (const [k, v] of entries) {
        lines.push('- ' + escapeMd(k) + '：' + escapeMd(typeof v === 'object' ? JSON.stringify(v) : v));
      }
    }
    if (r.collectedAt) lines.push('- 采集时间：' + escapeMd(r.collectedAt));
    lines.push('');
  }

  lines.push('## 来源与可信度');
  lines.push('');
  lines.push('| 来源 | 状态 | 采集时间 |');
  lines.push('|---|---|---|');
  for (const r of results) {
    lines.push('| ' + escapeMd(r.source || '') + ' | ' + (r.valid === false ? '失败' : '成功') + ' | ' + (r.collectedAt || '—') + ' |');
  }
  lines.push('');
  lines.push('> 说明：本报告仅聚合公开可访问信息与使用者自配置数据源；结论需结合来源证据人工核验。');

  return lines.join('\n');
}

module.exports = { buildMarkdown, sourcesForField };
