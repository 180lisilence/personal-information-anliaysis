'use strict';

// 手机号侦察 —— 适配外部 PhoneInfoga 二进制（Go 工具，国际号码体系）。
// 二进制放在 PATH 或 third_party/phoneinfoga/ 下即自动启用；缺失则优雅降级。
// 国内号码归属地由本地离线 phone 数据源负责，本源补充国际运营商 / 足迹信息。

const Scanner = require('./base');
const ext = require('../core/external-tool');

const PHONE_RE = /^\+?\d{7,15}$/;

class PhoneInfogaPhoneScanner extends Scanner {
  constructor() {
    super('phoneinfoga-phone');
    this.meta = { id: 'phoneinfoga-phone', description: 'PhoneInfoga 手机号国际侦察（外部二进制）', version: '0.3.0' };
  }

  canHandle(input) {
    return PHONE_RE.test((input || '').trim());
  }

  locate() {
    return ext.locateBinary('phoneinfoga', ['phoneinfoga/phoneinfoga.exe', 'phoneinfoga/phoneinfoga']);
  }

  async scan(input) {
    const number = (input || '').trim();
    const bin = this.locate();
    if (!bin) {
      return { source: 'phoneinfoga-phone', error: 'PhoneInfoga 未安装（放置 phoneinfoga 二进制到 PATH 或 third_party/phoneinfoga/）', data: null };
    }

    const res = await ext.run(bin, ['scan', '-n', number], { timeout: 90000 });
    const fields = {};
    const lines = (res.out || '').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*([A-Za-z][A-Za-z /_-]+?)\s*:\s*(.+?)\s*$/);
      if (m) fields[m[1].trim()] = m[2].trim();
    }

    return {
      source: 'phoneinfoga-phone',
      data: { phone: number, fields, raw: (res.out || '').slice(0, 1500) },
      error: res.code !== 0 ? 'PhoneInfoga 退出码 ' + res.code : null,
    };
  }

  async healthCheck() {
    const ok = !!this.locate();
    return { ok, reason: ok ? '二进制已定位' : '未找到 phoneinfoga 二进制' };
  }
}

module.exports = PhoneInfogaPhoneScanner;
