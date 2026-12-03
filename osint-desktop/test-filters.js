'use strict';

// 数据层验证：历史多维筛选（关键字 / 有效性）与结果去重。
const db = require('./src/core/db');
const { dedupeResults } = require('./src/core/aggregate');

// 写入两条测试记录
db.recordScan('13800138000', { name: '张三', phone: '13800138000' }, {}, [
  { source: 'phone', data: { province: '广东', city: '汕头' } },
]);
db.recordScan('50010319900307657X', { name: '李四', idcard: '50010319900307657X' }, {}, [
  { source: 'idcard', data: { birth: '1990-03-07' } },
]);

// 关键字筛选
const byQ = db.listResults({ q: '13800138000' });
console.log('关键字 13800138000 命中 =', byQ.length);
if (byQ.length === 0) throw new Error('关键字筛选未命中');

// 有效性筛选：构造一条失败结果
db.recordScan('13900139000', {}, {}, [{ source: 'online-phone', error: 'timeout' }]);
const failed = db.listResults({ valid: 'false' });
console.log('失败记录命中 =', failed.length);
if (!failed.some((t) => t.results.some((r) => r.valid === false))) throw new Error('有效性筛选未命中失败项');

// 去重：同源同值只保留一条
const deduped = dedupeResults([
  { source: 'phone', data: { a: 1 } },
  { source: 'phone', data: { a: 1 } },
  { source: 'phone', data: { a: 2 } },
]);
console.log('去重后条数 =', deduped.length);
if (deduped.length !== 2) throw new Error('去重结果不正确');

console.log('结果: 筛选与去重通过');
db.close();
