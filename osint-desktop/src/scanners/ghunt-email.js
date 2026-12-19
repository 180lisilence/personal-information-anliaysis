'use strict';

// Google 账号邮箱侦察 —— 适配外部 GHunt（Python）。
// 源码放在 third_party/ghunt/ 并完成 `ghunt login` 登录态后自动启用；
// 缺 Python / 源码 / 登录态时优雅降级，不阻断其他数据源。

const Scanner = require('./base');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ext = require('../core/external-tool');

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

class GhuntEmailScanner extends Scanner {
  constructor() {
    super('ghunt-email');
    this.meta = { id: 'ghunt-email', description: 'GHunt Google 账号邮箱侦察（Python，需登录态）', version: '0.3.0' };
  }

  canHandle(input) {
    return EMAIL_RE.test((input || '').trim());
  }

  locate() {
    return ext.locatePythonScript(path.join('ghunt', 'cli.py'));
  }

  async scan(input) {
    const email = (input || '').trim();
    const cli = this.locate();
    if (!cli) {
      return { source: 'ghunt-email', error: 'GHunt 未安装（源码放置到 third_party/ghunt/）', data: null };
    }
    if (!ext.pythonAvailable()) {
      return { source: 'ghunt-email', error: '未检测到 Python 解释器，GHunt 不可用', data: null };
    }

    const outFile = path.join(os.tmpdir(), 'ghunt_' + Date.now() + '.json');
    const cwd = path.dirname(path.dirname(cli)); // third_party/ghunt
    const res = await ext.run(ext.PYTHON, ['-m', 'ghunt.cli', 'email', email, '--json', outFile], {
      cwd, timeout: 120000,
    });

    let parsed = null;
    if (fs.existsSync(outFile)) {
      try { parsed = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch (e) { parsed = null; }
      try { fs.unlinkSync(outFile); } catch (e) { /* ignore */ }
    }

    const error = res.code !== 0
      ? 'GHunt 退出码 ' + res.code + '（可能需要 ghunt login 登录态）'
      : null;

    return {
      source: 'ghunt-email',
      data: { email, result: parsed, raw: (res.out || res.err || '').slice(0, 1500) },
      error,
    };
  }

  async healthCheck() {
    const hasCli = !!this.locate();
    const hasPy = ext.pythonAvailable();
    return { ok: hasCli && hasPy, reason: hasCli && hasPy ? 'GHunt 源码与 Python 已就绪' : 'GHunt 源码或 Python 缺失' };
  }
}

module.exports = GhuntEmailScanner;
