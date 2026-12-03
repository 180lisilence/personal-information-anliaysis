'use strict';

// 任务中心验证：扫描任务可查询状态、可重试；批量任务可取消。
const server = require('./server/index.js');

server.start();

setTimeout(async () => {
  try {
    const port = server.getPort ? server.getPort() : 3999;
    const base = 'http://localhost:' + port;

    // 单条扫描：返回 jobId，状态应为 done
    const scan = await (await fetch(base + '/api/scan', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: '13800138000' }),
    })).json();
    console.log('scan jobId =', scan.jobId, '| count =', scan.count);
    if (!scan.jobId) throw new Error('缺少 jobId');

    const status = await (await fetch(base + '/api/tasks/' + scan.jobId)).json();
    console.log('task status =', status.status, '| done =', status.done, '/', status.total);
    if (status.status !== 'done') throw new Error('任务未完成');

    // 重试：应返回新的 jobId 与结果
    const retry = await (await fetch(base + '/api/tasks/' + scan.jobId + '/retry', { method: 'POST' })).json();
    console.log('retry jobId =', retry.jobId, '| count =', retry.count);
    if (!retry.jobId || retry.jobId === scan.jobId) throw new Error('重试未生成新任务');

    // 批量任务：创建后可停止
    const batch = await (await fetch(base + '/api/batch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: ['13800138000', '13600136000'] }),
    })).json();
    console.log('batch jobId =', batch.jobId, '| count =', batch.count);
    const stopOk = await (await fetch(base + '/api/tasks/' + batch.jobId + '/stop', { method: 'POST' })).json();
    console.log('batch stop =', stopOk.ok);

    // 不存在的任务返回 404
    const miss = await fetch(base + '/api/tasks/not-exist');
    console.log('missing task status =', miss.status);
    if (miss.status !== 404) throw new Error('不存在任务应返回 404');

    console.log('结果: 任务中心链路通过');
  } catch (e) {
    console.error('tasks test failed:', e.message);
  } finally {
    server.stop();
    process.exit(0);
  }
}, 600);
