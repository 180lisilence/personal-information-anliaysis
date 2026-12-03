'use strict';

// Scanner 基类：所有数据源插件统一实现 canHandle + scan。
// 插件 schema 约定：
//   name        数据源名称（必填）
//   meta        { id, description, version } 可选元信息
//   canHandle(input)  返回 true 表示本插件能处理该输入
//   scan(input)      返回 { source, valid?, data, meta?, error? }
//   healthCheck()    可选，返回 { ok, reason } 用于数据源健康检查
class Scanner {
  constructor(name) {
    this.name = name;
    this.meta = { id: name, description: '', version: '0.1.0' };
  }

  // 返回 true 表示本插件能处理该输入
  canHandle(/* input */) {
    return false;
  }

  // 返回结构: { source: string, valid?: boolean, data: object, meta?: object, error?: string }
  async scan(/* input */) {
    return { source: this.name, data: null };
  }

  // 健康检查：默认不探测，子类可覆盖以检查依赖 / 可达性
  async healthCheck() {
    return { ok: true, reason: '' };
  }
}

module.exports = Scanner;
