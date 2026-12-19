'use strict';

// 规则化探测引擎离线验证：规则加载、字段归一、占位替换、存在性判定、NSFW 过滤。
const ruleProbe = require('./src/core/rule-probe');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

(async () => {
  try {
    const sherlock = ruleProbe.loadSherlockRules();
    const wmn = ruleProbe.loadWmnRules();
    const bb = ruleProbe.loadBlackbirdEmailRules();

    assert(sherlock.length > 100, 'Sherlock 规则数量过少: ' + sherlock.length);
    assert(wmn.length > 300, 'WMN 规则数量过少: ' + wmn.length);
    assert(bb.length >= 10, 'Blackbird 邮箱规则数量过少: ' + bb.length);

    for (const r of [...sherlock, ...wmn, ...bb]) {
      assert(r.urlTemplate && /^https?:\/\//.test(r.urlTemplate), '规则缺少合法 URL: ' + JSON.stringify(r));
      assert(['GET', 'POST'].includes(r.method), '规则方法非法: ' + r.method);
      assert(r.expect && typeof r.expect.code === 'number', '规则 expect 缺 code');
      assert(r.miss && typeof r.miss.code === 'number', '规则 miss 缺 code');
    }

    // NSFW 类别应被默认过滤
    const all = [...sherlock, ...wmn, ...bb];
    assert(!all.some((r) => r.nsfw), '存在未过滤的 NSFW 规则');
    assert(!all.some((r) => /xvideos/i.test(r.urlTemplate)), 'NSFW 站点未被排除');

    // 占位符替换与编码
    const u = ruleProbe.applyTemplate('https://x.com/{account}/', 'a b+c');
    assert(u === 'https://x.com/a%20b%2Bc/', 'URL 编码错误: ' + u);

    // 存在性判定
    const rule = {
      expect: { code: 200, strings: ['displayName'] },
      miss: { code: 404, strings: ['User not found'] },
    };
    assert(ruleProbe.matchesExpect(rule, 200, '{"displayName":"x"}') === true, '应命中存在特征');
    assert(ruleProbe.matchesExpect(rule, 404, '{"displayName":"x"}') === false, '状态码不符不应命中');
    assert(ruleProbe.matchesMiss(rule, 404, 'User not found') === true, '应命中缺失特征');
    assert(ruleProbe.matchesMiss(rule, 200, 'User not found') === true, '正文含缺失串应判缺失');

    // SHA256（Gravatar 邮箱摘要）
    const h = ruleProbe.sha256Hex('User@Example.com');
    assert(/^[0-9a-f]{64}$/.test(h), 'sha256 格式非法: ' + h);

    // 扫描器 canHandle
    const Sherlock = require('./src/scanners/sherlock-username');
    const Wmn = require('./src/scanners/whatsmyname-username');
    const Bb = require('./src/scanners/blackbird-email');
    const Gh = require('./src/scanners/ghunt-email');
    const E2p = require('./src/scanners/email2phone');
    const Pi = require('./src/scanners/phoneinfoga-phone');

    const s1 = new Sherlock();
    assert(s1.canHandle('alice_01') === true, '用户名应命中 Sherlock');
    assert(s1.canHandle('alice@example.com') === false, '邮箱不应命中用户名扫描器');

    const b = new Bb();
    assert(b.canHandle('alice@example.com') === true, '邮箱应命中 Blackbird');
    assert(b.canHandle('alice01') === false, '用户名不应命中邮箱扫描器');

    const g = new Gh();
    assert(g.canHandle('alice@example.com') === true, '邮箱应命中 GHunt');
    const e2 = new E2p();
    assert(e2.canHandle('alice@example.com') === true, '邮箱应命中 email2phone');
    const pi = new Pi();
    assert(pi.canHandle('+12345678901') === true, '号码应命中 PhoneInfoga');

    console.log(`规则加载: sherlock=${sherlock.length} wmn=${wmn.length} blackbird=${bb.length}`);
    console.log('结果: 规则探测引擎测试通过');
  } catch (e) {
    console.error('rule-probe test failed:', e.message);
    process.exit(1);
  }
})();
