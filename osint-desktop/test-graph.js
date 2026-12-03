'use strict';

// 图谱 / 时间线验证：节点与边带来源证据，时间线事件保留出处。
const { buildGraph, buildTimeline } = require('./src/core/graph');

const standard = { name: '张三', phone: '13800138000', idcard: '440524199001011234', address: '广东汕头' };
const results = [
  { source: 'phone', data: { province: '广东', city: '汕头' }, collectedAt: '2026-12-03T10:00:00.000Z' },
  { source: 'online-phone', data: { email: 'zhangsan@example.com' }, collectedAt: '2026-12-03T10:01:00.000Z' },
];

const graph = buildGraph(standard, results);
console.log('图谱节点 =', graph.nodes.length, '| 边 =', graph.edges.length);

const sourceNodes = graph.nodes.filter((n) => n.type === 'source');
if (sourceNodes.length !== 2) throw new Error('数据源节点数量不正确');
const emailNode = graph.nodes.find((n) => n.type === 'email');
if (!emailNode) throw new Error('未提取到邮箱节点');
if (!emailNode.source) throw new Error('邮箱节点缺少来源证据');

const edgesWithSource = graph.edges.filter((e) => e.source);
console.log('带来源的边 =', edgesWithSource.length);
if (edgesWithSource.length === 0) throw new Error('边缺少来源');

const timeline = buildTimeline(standard, results);
console.log('时间线事件 =', timeline.events.length);
const collectEvents = timeline.events.filter((e) => e.type === 'collect');
if (collectEvents.length !== 2) throw new Error('采集事件数量不正确');
if (!collectEvents.every((e) => e.source)) throw new Error('采集事件缺少来源');

console.log('结果: 图谱证据链与时间线通过');
