'use strict';

// 邮箱注册检测 —— 基于 Blackbird 规则集（third_party/blackbird，多站点 POST/GET）。
// 作为 holehe 的补充规则源；本地规则 + 内置 fetch 直连，不依赖 Python；缺失时优雅降级。

const Scanner = require('./base');
const ruleProbe = require('../core/rule-probe');
const config = require('../core/config');

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function maxSites() {
  const n = config.dataSources && config.dataSources.maxSitesPerSource;
  return Number.isInteger(n) && n > 0 ? n : 120;
}

class BlackbirdEmailScanner extends Scanner {
  constructor() {
    super('blackbird-email');
    this.meta = { id: 'blackbird-email', description: 'Blackbird 规则集邮箱注册检测', version: '0.3.0' };
  }

  canHandle(input) {
    return EMAIL_RE.test((input || '').trim());
  }

  async scan(input) {
    const email = (input || '').trim();
    const rules = ruleProbe.loadBlackbirdEmailRules();
    if (!rules.length) {
      return { source: 'blackbird-email', error: 'Blackbird 邮箱规则集缺失（third_party/blackbird）', data: null };
    }
    const slice = rules.slice(0, maxSites());
    const out = await ruleProbe.probeAll(slice, email, { concurrency: 6, timeout: 12000 });
    const hits = out.filter((r) => r.found).map((r) => ({
      name: r.name, url: r.url, status: r.status, category: r.category, source: r.source,
    }));
    return {
      source: 'blackbird-email',
      data: { email, total: rules.length, scanned: slice.length, registered: hits.length, hits },
    };
  }

  async healthCheck() {
    const ok = ruleProbe.loadBlackbirdEmailRules().length > 0;
    return { ok, reason: ok ? '规则集已加载' : '规则集缺失（third_party/blackbird）' };
  }
}

module.exports = BlackbirdEmailScanner;
