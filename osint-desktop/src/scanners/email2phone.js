'use strict';

// 邮箱反查手机号 —— 适配外部 email2phonenumber（Python，PoC 侧信道）。
// 源码放在 third_party/email2phonenumber/ 后自动启用；缺 Python / 源码时优雅降级。
// 注意：上游目标站点已普遍加验证码 / 邮箱码保护，该源命中率有限，仅作补充。

const Scanner = require('./base');
const path = require('path');
const ext = require('../core/external-tool');

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

class Email2PhoneScanner extends Scanner {
  constructor() {
    super('email2phone');
    this.meta = { id: 'email2phone', description: 'email2phonenumber 邮箱反查手机号（Python，PoC）', version: '0.3.0' };
  }

  canHandle(input) {
    return EMAIL_RE.test((input || '').trim());
  }

  locate() {
    return ext.locatePythonScript(path.join('email2phonenumber', 'email2phonenumber.py'));
  }

  async scan(input) {
    const email = (input || '').trim();
    const script = this.locate();
    if (!script) {
      return { source: 'email2phone', error: 'email2phonenumber 未安装（源码放置到 third_party/email2phonenumber/）', data: null };
    }
    if (!ext.pythonAvailable()) {
      return { source: 'email2phone', error: '未检测到 Python 解释器，email2phonenumber 不可用', data: null };
    }

    const cwd = path.dirname(script);
    const res = await ext.run(ext.PYTHON, ['email2phonenumber.py', 'scrape', '-e', email], {
      cwd, timeout: 120000,
    });

    const phones = [];
    const re = /\+?\d{7,15}/g;
    let m;
    const text = (res.out || '') + '\n' + (res.err || '');
    while ((m = re.exec(text))) {
      const v = m[0];
      if (!phones.includes(v)) phones.push(v);
    }

    return {
      source: 'email2phone',
      data: { email, phones, raw: text.slice(0, 1500) },
      error: res.code !== 0 ? 'email2phonenumber 退出码 ' + res.code : null,
    };
  }

  async healthCheck() {
    const hasScript = !!this.locate();
    const hasPy = ext.pythonAvailable();
    return { ok: hasScript && hasPy, reason: hasScript && hasPy ? '源码与 Python 已就绪' : '源码或 Python 缺失' };
  }
}

module.exports = Email2PhoneScanner;
