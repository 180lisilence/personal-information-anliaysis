'use strict';

// 版本检查验证：离线返回当前版本；远端不可达时降级不报错。
const version = require('./src/core/version');

(async () => {
  try {
    const offline = await version.check('');
    console.log('离线检查 =', JSON.stringify(offline));
    if (!offline.current) throw new Error('缺少当前版本号');
    if (offline.hasUpdate !== false) throw new Error('离线状态不应判定有更新');

    // 不可达地址应降级为离线结果，而不是抛异常
    const bad = await version.check('http://127.0.0.1:1/nonexistent-manifest.json');
    console.log('坏地址降级 =', bad.source, '| error =', bad.error ? '有' : '无');
    if (bad.hasUpdate !== false) throw new Error('坏地址不应判定有更新');

    console.log('结果: 版本检查通过');
  } catch (e) {
    console.error('version test failed:', e.message);
    process.exit(1);
  }
})();
