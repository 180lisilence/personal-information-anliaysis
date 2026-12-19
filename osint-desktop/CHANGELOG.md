# 变更记录

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与语义化版本。

## [0.3.0] — 开源单点数据源接入

### 新增
- 规则化站点探测引擎（`src/core/rule-probe.js`）：统一加载 Sherlock / WhatsMyName / Blackbird 三套开源站点规则，内置受控并发池直连探测，不依赖 Python / Go 运行时。
- `sherlock-username`：Sherlock 规则集用户名跨站存在性检测（473 站，已过滤 NSFW）。
- `whatsmyname-username`：WhatsMyName 规则集用户名跨站存在性检测（652 站，已过滤 NSFW）。
- `blackbird-email`：Blackbird 规则集邮箱注册检测（补充 holehe）。
- `phoneinfoga-phone`：适配外部 PhoneInfoga 二进制，手机号国际侦察（缺失优雅降级）。
- `ghunt-email`：适配外部 GHunt，Google 账号邮箱侦察（需 Python 3.10+ 与登录态，缺失降级）。
- `email2phone`：适配外部 email2phonenumber，邮箱反查手机号 PoC（缺失降级）。
- 配置项：`dataSources.excludeNsfw`（默认开启）、`dataSources.maxSitesPerSource`（单源探测上限）。

### 变更
- 规则数据集落盘 `third_party/whatsmyname/`、`third_party/blackbird/`，第三方来源与许可证清单同步更新。

## [0.2.0] — 可维护 MVP

### 新增
- 工程基线：`.gitignore`、CI 工作流、README 环境/开发/测试/打包说明、第三方来源与许可证清单。
- 安全加固：本地后端仅绑定回环地址、Origin/CORS 白名单、请求体限制、路径穿越与命令注入防护、操作审计日志。
- 功能分级：侦察 / 爆破 / 注入 / 接管类高风险接口默认关闭，纳入实验/授权模式。
- 可复现性：Python 环境检测与失败诊断、依赖锁定文件与安装脚本。
- 数据层：SQLite 持久化（任务 / 结果 / 数据源 / 证据 / 审计），JSON 旧数据迁移，敏感字段脱敏。
- 呈现层：Markdown 人物档案报告、轻量关系图谱与时间线、结果来源与可信度标记；前端对接图谱 / 时间线面板与历史记录列表。
- 插件治理：统一插件 schema、健康检查、失败原因分类；结果标准化挂载 errorCode / 可读原因 / collectedAt。
- 任务中心：长任务进度、状态查询、取消与重试（`/api/tasks*`）。
- 数据层：历史多维筛选（关键字 / 有效性 / 时间范围 / 来源）、同源同值结果去重；批量 CSV 补来源列与采集时间列。
- 运维底座：本地日志与导出、架构决策记录（ADR）、版本路线图；版本更新检查离线框架（可配置清单 URL，失败降级）；反馈本地落库与前端错误上报；签名 / 自动更新方案评估（ADR-0004）。
- 测试：新增任务中心、筛选去重、图谱证据链、版本检查、反馈链路套件，离线回归 21/21 通过。

### 安全
- 敏感配置（Cookie / Token / apiHash / 代理密码）不再明文散落，落盘加密或脱敏。
- 本地接口拒绝跨站浏览器调用。

## [0.1.0] — 基线版本

### 已具备
- 离线：手机号归属地 / 运营商解析，身份证解析（地区、生日、性别、生肖、星座、校验位）。
- 在线：搜索引擎 dork 足迹、用户名 / 邮箱公开足迹、maigret / holehe 包装（Python 链路可选）。
- 配置化数据源：自定义接口、人搜 / 泄露库模板、Telegram MTProto 机器人查询。
- 自动化：自动找源、一步接入、后台侦察、爆破 / 注入、Token 提取与接管、直调接口、一键接管链条。
- 批量解析、JSON / CSV 导出、NSIS 安装包与免安装直跑版。
