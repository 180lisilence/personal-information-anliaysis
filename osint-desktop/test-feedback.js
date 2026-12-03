'use strict';

// 反馈落库验证：提交后可查询；空内容返回 400。
const server = require('./server/index.js');

server.start();

setTimeout(async () => {
  try {
    const port = server.getPort ? server.getPort() : 3999;
    const base = 'http://localhost:' + port;

    const post = await fetch(base + '/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'bug', message: '测试反馈：批量导出缺来源列', contact: '' }),
    });
    const posted = await post.json();
    console.log('提交反馈 =', JSON.stringify(posted));
    if (!posted.ok) throw new Error('反馈提交失败');

    const list = await (await fetch(base + '/api/feedback')).json();
    const hit = (list.items || []).some((f) => f.message.includes('批量导出缺来源列'));
    console.log('反馈列表命中 =', hit);
    if (!hit) throw new Error('反馈未落库');

    const empty = await fetch(base + '/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '' }),
    });
    console.log('空内容状态 =', empty.status);
    if (empty.status !== 400) throw new Error('空内容应返回 400');

    console.log('结果: 反馈链路通过');
  } catch (e) {
    console.error('feedback test failed:', e.message);
  } finally {
    server.stop();
    process.exit(0);
  }
}, 600);
