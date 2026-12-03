'use strict';

// 失败原因分类：把各源抛出的错误归并为可展示的错误码与可读原因。

const RULES = [
  { code: 'TIMEOUT', match: /timeout|abort|超时/i },
  { code: 'CAPTCHA', match: /captcha|验证码|滑块/i },
  { code: 'AUTH', match: /401|403|登录失效|未授权|unauthorized|forbidden/i },
  { code: 'RATE_LIMIT', match: /429|限流|rate.?limit|too many/i },
  { code: 'PARSE', match: /json|parse|解析|schema/i },
  { code: 'NETWORK', match: /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|network|网络|dns/i },
];

const REASON_TEXT = {
  NETWORK: '网络连接失败（检查代理 / 目标可达性）',
  TIMEOUT: '请求超时，目标响应过慢',
  CAPTCHA: '触发验证码，需人工通过后重试',
  AUTH: '登录态失效或未授权',
  RATE_LIMIT: '触发限流，请降低频率后重试',
  PARSE: '返回内容解析失败',
  UNKNOWN: '未知错误，查看原始响应',
};

function classify(error) {
  const msg = String((error && (error.message || error)) || '');
  for (const rule of RULES) {
    if (rule.match.test(msg)) return { code: rule.code, reason: REASON_TEXT[rule.code] };
  }
  return { code: 'UNKNOWN', reason: REASON_TEXT.UNKNOWN };
}

module.exports = { classify, REASON_TEXT };
