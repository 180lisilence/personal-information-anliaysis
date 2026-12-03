'use strict';

// 聚合引擎：把多个 scanner 的结果合并为统一画像。
// M5 将在此扩展关系图谱构建与跨实体关联。

function aggregate(input, results) {
  const attributes = {};
  const entities = {};
  (results || []).forEach((r) => {
    if (r && r.data && typeof r.data === 'object') {
      Object.assign(attributes, r.data);
      entities[r.source] = r.data;
    }
  });
  return {
    input,
    profile: attributes,
    bySource: entities,
  };
}

// 结果去重：同一数据源返回完全相同的结构化结果只保留一条。
function dedupeResults(results) {
  const seen = new Set();
  const out = [];
  for (const r of results || []) {
    const key = (r.source || '') + '|' + JSON.stringify(r.data == null ? null : r.data);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

module.exports = { aggregate, dedupeResults };
