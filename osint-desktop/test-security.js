'use strict';

// 安全专项测试：Origin 拦截、高风险闸门、路径/命令注入防护、凭据加密往返。
// 不发真实外部请求，全部本地离线校验。

const security = require('./src/core/security');
const secret = require('./src/core/secret-store');

let pass = 0, fail = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log((ok ? 'PASS ' : 'FAIL ') + label + ' => ' + JSON.stringify(actual) +
    (ok ? '' : ' (期望 ' + JSON.stringify(expected) + ')'));
  ok ? pass++ : fail++;
}

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; },
    setHeader() {},
  };
}

// 1. CORS / Origin 拦截
(function corsTests() {
  // 非回环 Origin 应被拒绝
  let res = mockRes();
  let nextCalled = false;
  security.corsSafe({ headers: { origin: 'https://evil.example.com' } }, res, () => { nextCalled = true; });
  check('跨站 Origin 拒绝 403', res.statusCode, 403);
  check('跨站 Origin 不进入路由', nextCalled, false);

  // 回环 Origin 放行
  res = mockRes(); nextCalled = false;
  security.corsSafe({ headers: { origin: 'http://127.0.0.1:3999' } }, res, () => { nextCalled = true; });
  check('回环 Origin 放行', nextCalled, true);

  // 无 Origin（本机脚本）放行
  res = mockRes(); nextCalled = false;
  security.corsSafe({ headers: {} }, res, () => { nextCalled = true; });
  check('无 Origin 放行', nextCalled, true);
})();

// 2. 高风险闸门
(function gateTests() {
  delete process.env.OSINT_EXPERIMENTAL;
  let res = mockRes();
  let nextCalled = false;
  security.requireExperimental({}, res, () => { nextCalled = true; });
  check('默认关闭高风险接口 403', res.statusCode, 403);
  check('默认关闭不进入路由', nextCalled, false);

  process.env.OSINT_EXPERIMENTAL = '1';
  res = mockRes(); nextCalled = false;
  security.requireExperimental({}, res, () => { nextCalled = true; });
  check('测试旁路环境变量放行', nextCalled, true);
  delete process.env.OSINT_EXPERIMENTAL;
})();

// 3. 路径 / 命令注入防护
(function guardTests() {
  let threw = false;
  try { security.safePath('../etc/passwd'); } catch (e) { threw = true; }
  check('拒绝上级跳转路径', threw, true);

  threw = false;
  try { security.safePath('a\0b'); } catch (e) { threw = true; }
  check('拒绝空字节路径', threw, true);

  threw = false;
  try { security.safePath('C:\\Windows\\system32'); } catch (e) { threw = true; }
  check('拒绝绝对路径', threw, true);

  check('安全相对路径放行', security.safePath('query/result'), 'query/result');

  threw = false;
  try { security.safeShellArg('127.0.0.1; rm -rf /'); } catch (e) { threw = true; }
  check('拒绝命令注入字符', threw, true);

  check('干净参数放行', security.safeShellArg('13800138000'), '13800138000');
})();

// 4. 凭据加密往返
(function secretTests() {
  const orig = { cookie: 'sid=x', token: 't-1', nested: { authorization: 'Bearer z' }, name: '张三' };
  const sealed = secret.sealDeep(orig);
  const leaked = JSON.stringify(sealed).includes('sid=x') || JSON.stringify(sealed).includes('Bearer z');
  check('落盘不含明文敏感值', leaked, false);
  const opened = secret.openDeep(sealed);
  check('解密往返一致', JSON.stringify(opened), JSON.stringify(orig));
})();

// 5. 本地令牌闸门
(function tokenGateTests() {
  const config = require('./src/core/config');
  const saved = { requireToken: config.security.requireToken, localToken: config.security.localToken };
  try {
    // 闸门关闭时放行
    config.security.requireToken = false;
    let res = mockRes(); let next = false;
    security.authToken({ headers: {} }, res, () => { next = true; });
    check('令牌闸门关闭时放行', next, true);

    // 开启且令牌匹配
    config.security.requireToken = true;
    config.security.localToken = 'secret-123';
    res = mockRes(); next = false;
    security.authToken({ headers: { 'x-local-token': 'secret-123' } }, res, () => { next = true; });
    check('令牌匹配放行', next, true);

    // 开启但令牌缺失 → 401
    res = mockRes(); next = false;
    security.authToken({ headers: {} }, res, () => { next = true; });
    check('缺令牌拒绝 401', res.statusCode, 401);
    check('缺令牌不进入路由', next, false);

    // 开启但令牌错误 → 401
    res = mockRes(); next = false;
    security.authToken({ headers: { 'x-local-token': 'wrong' } }, res, () => { next = true; });
    check('错令牌拒绝 401', res.statusCode, 401);
  } finally {
    config.security.requireToken = saved.requireToken;
    config.security.localToken = saved.localToken;
  }
})();

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
