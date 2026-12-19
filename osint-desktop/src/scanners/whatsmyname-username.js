'use strict';

// 用户名跨站存在性检测 —— 基于 WhatsMyName 规则集（third_party/whatsmyname，691 站）。
// 本地规则 + 内置 fetch 直连探测，不依赖 Python / 外部运行时；规则缺失时优雅降级。

const Scanner = require('./base');
const ruleProbe = require('../core/rule-probe');
const config = require('../core/config');

const USERNAME_RE = /^[a-zA-Z][a-zA-Z0-9._-]{1,39}$/;

function maxSites() {
  const n = config.dataSources && config.dataSources.maxSitesPerSource;
  return Number.isInteger(n) && n > 0 ? n : 150;
}

class WhatsMyNameUsernameScanner extends Scanner {
  constructor() {
    super('whatsmyname-username');
    this.meta = { id: 'whatsmyname-username', description: 'WhatsMyName 规则集用户名跨站存在性检测', version: '0.3.0' };
  }

  canHandle(input) {
    return USERNAME_RE.test((input || '').trim());
  }

  async scan(input) {
    const username = (input || '').trim();
    const rules = ruleProbe.loadWmnRules();
    if (!rules.length) {
      return { source: 'whatsmyname-username', error: 'WhatsMyName 规则集缺失（third_party/whatsmyname）', data: null };
    }
    const slice = rules.slice(0, maxSites());
    const out = await ruleProbe.probeAll(slice, username, { concurrency: 8, timeout: 12000 });
    const hits = out.filter((r) => r.found).map((r) => ({
      name: r.name, url: r.url, status: r.status, category: r.category, source: r.source,
    }));
    return {
      source: 'whatsmyname-username',
      data: { username, total: rules.length, scanned: slice.length, found: hits.length, hits },
    };
  }

  async healthCheck() {
    const ok = ruleProbe.loadWmnRules().length > 0;
    return { ok, reason: ok ? '规则集已加载' : '规则集缺失（third_party/whatsmyname）' };
  }
}

module.exports = WhatsMyNameUsernameScanner;
