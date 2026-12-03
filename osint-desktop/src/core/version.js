'use strict';

// 版本信息与更新检查：
// - 本地版本号取自 package.json；
// - 未配置更新源时仅返回本地版本（离线可用，不报错）；
// - 配置更新源后，短时超时拉取远端清单，网络/解析失败降级为离线结果，不阻断界面。

let current = '0.0.0';
try {
  current = require('../../package.json').version || current;
} catch (e) { /* 缺 package.json 时保留默认值 */ }

async function check(updateUrl) {
  const base = {
    current,
    checkedAt: new Date().toISOString(),
    source: 'local',
    hasUpdate: false,
    latest: null,
    error: null,
  };
  if (!updateUrl) return base;

  let ctrl;
  try {
    ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const resp = await fetch(updateUrl, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'osint-desktop/' + current, Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const j = await resp.json();
    const latest = j.versionName || j.version || j.latest || j.versionName || null;
    base.latest = latest;
    base.source = 'remote';
    base.hasUpdate = !!latest && String(latest) !== String(current);
  } catch (e) {
    base.error = e && e.message ? e.message : String(e);
  } finally {
    if (ctrl && typeof ctrl.abort === 'function') { /* 已在超时/结束时处理 */ }
  }
  return base;
}

module.exports = { check, getCurrent: () => current };
