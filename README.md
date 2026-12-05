# 个人信息聚合工具（OSINT 聚合工作台）

输入手机号 / 身份证号 / 用户名 / 邮箱等片段，从离线库与公开网络聚合信息，归集为姓名、住址、电话、身份证号四个核心字段，以表格、关系图谱、时间线和 Markdown 档案呈现，结果默认仅存本地。

## 工程组成

| 目录 | 形态 | 说明 |
|---|---|---|
| `osint-desktop/` | Windows 桌面端 | Electron 外壳 + 本地 Express 后端，扫描、解析、持久化、可视化全部在此 |
| `osint-mobile/` | Android 瘦客户端 | 原生界面 + `HttpURLConnection` 调本地后端 REST，不内置扫描逻辑 |
| `crawler/` | 桌面网页爬虫 | Python（tkinter 面板 + 命令行），抓取网页正文 / 标题 / 链接写 txt，可打包单文件 exe |
| `apk/` | Android 网页爬虫 | 离线构建的 WebCrawler APK，功能对应桌面爬虫的手机版 |

## 功能概览

- **离线解析**：手机号归属地 / 运营商 / 邮编 / 区号；身份证地区、出生日期、年龄、性别、生肖、星座、校验位。
- **在线足迹**：搜索引擎 dork 公开足迹、用户名 / 邮箱公开足迹；可选 Python 源 maigret（用户名跨站）、holehe（邮箱注册检测）。
- **插件化数据源**：新增源只需在 `osint-desktop/src/scanners/` 实现统一 `Scanner` 接口，启动自动加载；支持自定义接口、人搜 / 泄露库模板、登录态凭据注入。
- **聚合档案**：各源结果按字段别名归集到标准档案，附带来源、采集时间与可信度标记。
- **任务中心**：长任务进度、状态查询、取消与重试。
- **呈现与导出**：历史记录多维筛选、同源同值去重、批量 CSV（含来源列与采集时间列）、Markdown 报告、轻量关系图谱与时间线证据链。
- **本地持久化**：SQLite 存储任务 / 结果 / 数据源 / 证据 / 审计；敏感字段落盘加密或脱敏。
- **Telegram 链路（可选）**：MTProto 账号登录、全站找源、机器人试查；需要自备 apiId / apiHash 与会话。

## 目录结构

```
osint-desktop/
├── electron/        Electron 主进程与预加载
├── server/         本地 Express 后端与 HTTP 接口
├── src/scanners/   数据源插件
├── src/core/      聚合引擎、配置、会话、代理、侦察、凭据存储、日志等核心模块
├── renderer/      前端单页界面
├── data/          手机号归属地离线库
├── third_party/   复用的开源项目源码与许可证清单
├── config.json    端口、UA、速率、代理、自定义源、字段别名等配置
└── docs/          验收标准、测试报告、架构决策记录（ADR）

osint-mobile/      Android 瘦客户端（Manifest / Java / 资源 / 离线构建脚本）
crawler/           桌面网页爬虫（GUI + CLI + 打包脚本）
apk/               Android 网页爬虫源码与离线构建脚本
```

## 环境要求

- Node.js 22.x、npm 10.x
- 可选 Python 3.10+（仅 maigret / holehe 在线源需要；不装不影响离线底座）
- 操作系统：Windows 10 / 11（x64）；其他平台未做兼容性认证

## 安装与开发

```bash
cd osint-desktop
npm install

# 开发模式：启动 Electron 客户端（内置后端自动拉起）
npm run start

# 仅启动本地后端（http://127.0.0.1:3999）
npm run server
```

## 测试

```bash
# 离线测试套件（无需打包产物、无需真实设备）
npm test

# 打包后冒烟测试（需先启动 dist 内 exe，后端监听 3999）
npm run test:smoke
```

## 打包

```bash
# 产出 NSIS 安装包到 dist/
npm run build
```

国内网络建议先设置 Electron 镜像：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
npm run build -- --win
```

## 数据源

| 数据源 | 类型 | 说明 |
|--------|------|------|
| `phone` | 离线 | 手机号归属地、运营商、邮编、区号（phonedata 离线库） |
| `idcard` | 离线 | 身份证解析：地区、生日、年龄、性别、生肖、星座、校验位 |
| `online-phone` | 在线 | 搜索引擎公开足迹检索 |
| `online-username` | 在线 | 用户名 / 邮箱公开足迹检索 |
| `maigret-social` | 在线（可选 Python） | 用户名跨站点搜索 |
| `holehe-email` | 在线（可选 Python） | 邮箱注册检测 |
| `targets` | 配置化 | 带登录态 / Cookie / Token 的自定义接口 |
| `lookupProviders` | 配置化 | 人搜 / 泄露库模板，支持 JSON 路径、多字段拼接、HTML 正则提取 |

## 配置要点（`config.json`）

- `server.port`：本地服务端口；后端默认仅绑定回环地址。
- `proxy`：在线 fetch 与 my.telegram.org 申请凭据所用代理（HTTP / SOCKS5）。
- `rateLimit.maxPerMinute`：速率上限。
- `dataSources.excludeGov`：排除政府 / 党政军 / 公检法类站点（默认开启）。
- `profileMap`：字段别名归集映射（姓名 / 住址 / 电话 / 身份证）。
- `telegram`：apiId / apiHash / sessionString / 机器人模板。

## 安全与合规边界

- 本地后端只监听 `127.0.0.1`，非回环 Origin 的浏览器请求被拒绝。
- 侦察 / 爆破 / 注入 / 接管类高风险接口默认关闭，需显式进入实验 / 授权模式，动作写入审计日志。
- Cookie / Token / apiHash / 会话串等敏感凭据落盘加密，日志与导出不打印明文。
- 只聚合公开可访问数据；政府、党政军、公检法国安类站点不在采集范围。
- 结果默认仅存本机 SQLite，不上传远端；导出文件由使用者自行保管。

## 复用的开源项目

- [xluohome/phonedata](https://github.com/xluohome/phonedata) — 手机号归属地离线库
- [conzi/phone](https://github.com/conzi/phone) — 参考实现
- [soxoj/maigret](https://github.com/soxoj/maigret) — 用户名跨站搜索
- [sherlock-project/sherlock](https://github.com/sherlock-project/sherlock) — 用户名搜索
- [megadose/holehe](https://github.com/megadose/holehe) — 邮箱注册检测
- [OSINTool](https://gitee.com/djchanahcjd/osintool) — 桌面端结构参考

## 相关文档

- [开发记录](docs/开发记录.md)
- [后期方向展望](docs/后期方向展望.md)
- [AI 开发对话总结记录](docs/AI开发对话总结记录.md)
- 桌面端详细接口与测试脚本清单见 `osint-desktop/README.md` 与 `osint-desktop/docs/`
