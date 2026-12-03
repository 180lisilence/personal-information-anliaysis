# 版本路线图

> 对应评估结论：先工程化与合规收口，再做可交付增强，最后补运维闭环。

## M8 工程化与合规收口（当前版本 v0.2.0）

| 事项 | 状态 | 落点 |
|---|---|---|
| Git 基线 + `.gitignore` | ✅ 本地提交，待推送 origin | 仓库根 |
| README 环境 / 开发 / 测试 / 打包说明 | ✅ | `README.md` |
| 变更记录 | ✅ | `CHANGELOG.md` |
| 最小 CI | ✅ | `.github/workflows/ci.yml` |
| 回环绑定 + Origin/CORS 白名单 | ✅ | `src/core/security.js` |
| 高风险功能默认关闭 + 闸门 + 审计 | ✅ | `security.js` / `server/index.js` |
| 敏感凭据落盘加密 | ✅ | `src/core/secret-store.js` |
| Python 环境检测与诊断 | ✅ | `src/core/pythonenv.js` |
| 依赖锁定与安装脚本 | ✅ | `requirements.txt` / `scripts/install-python-deps.bat` |
| 验收标准 / 测试报告模板 | ✅ | `docs/acceptance.md` / `docs/test-report-template.md` |
| 安全专项测试 | ✅ | `test-security.js` |

## M9 可交付增强（v0.3.0）

| 事项 | 状态 | 说明 |
|---|---|---|
| SQLite 持久化 | ✅ 基础完成 | 任务 / 结果 / 数据源 / 证据 / 审计表 |
| 结果去重与多维筛选 | ✅ 完成 | 关键字 / 来源 / 有效性 / 时间范围；同源同值去重 |
| Markdown 报告导出 | ✅ | `/api/report/markdown`，字段级来源证据 |
| CSV 增强（来源列 / 采集时间） | ✅ 完成 | 批量 CSV 补来源、采集时间列 |
| 插件 schema / 健康检查 / 失败分类 | ✅ | `base.js`、`diagnose.js`、`/api/scanners/health`，结果标准化 errorCode/reason/collectedAt |
| 任务中心（进度 / 重试 / 取消） | ✅ 完成 | `jobs.js` 注册表，`/api/tasks*`，前端可重试 |

## M10 分析呈现

| 事项 | 状态 | 说明 |
|---|---|---|
| 轻量关系图谱 | ✅ 完成 | `/api/graph`，前端面板对接，节点/边带来源 |
| 时间线 | ✅ 完成 | `/api/timeline`，前端面板对接，事件保留出处 |
| 节点 / 边来源证据链 | ✅ 完成 | 节点证据字段、边来源、时间线证据、报告来源表 |

## M11 运维迭代

| 事项 | 状态 | 说明 |
|---|---|---|
| 本地日志与导出 | ✅ | `src/core/logger.js`、`/api/logs*`，前端错误钩子回写 |
| 运行指标 | ✅ | `/api/metrics`（内存 / 运行时长 / 数据量） |
| 版本更新检查 | ✅ 完成 | `/api/version/check`，离线框架，可配置清单 URL，失败降级 |
| 崩溃报告 / 反馈入口 | ✅ 完成 | `/api/feedback` 本地落库；前端错误钩子 |
| 安装包签名 / 自动更新评估 | ✅ 评估完成 | `docs/adr/0004-code-signing-and-autoupdate.md`，落地暂缓 |
| 里程碑复盘记录 | ✅ 完成 | `docs/retrospective.md`、`docs/test-report-0.2.0.md` |

## 暂缓事项

- 扩展更多爆破 / 注入 / 接管链
- 新增更多 HTML 抓取人搜源
- 复杂图谱引擎
- 自动登录换态的新站点适配
