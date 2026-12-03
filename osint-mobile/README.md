# OSINT 聚合工具 · Android 手机版（OsintMobile.apk）

桌面工程 `../osint-desktop` 的手机客户端。后端扫描、解析、持久化仍跑在 Node Express 后端；
手机端是**瘦客户端**：原生 Android 界面 + `HttpURLConnection` 调用后端 REST 接口，不内置扫描逻辑。

## 一、功能（手机端已实现）

| 模块 | 对应后端接口 | 说明 |
|---|---|---|
| 后端地址设置 | — | 地址存 SharedPreferences，默认 `http://127.0.0.1:3999`，可改局域网/远程后端 |
| 健康检查 | `GET /api/health` | 顶栏显示已加载数据源 |
| 单条聚合查询 | `POST /api/scan` | 输入手机号/身份证号，展示个人档案 + 各数据源结果 |
| 批量解析 | `POST /api/batch` | 每行一条，逐条补全姓名/住址/省/市/运营商/出生/性别 |
| 历史记录 | `GET /api/history` | 列出最近查询任务与档案摘要 |
| 数据源列表 | `GET /api/quick/targets` | 展示已接入数据源的启停状态、网址、类型、方法 |

## 二、未纳入手机端（保留在桌面端）

- Telegram 账号登录、找源、机器人试查（需会话、代理、验证码）。
- 后台突破：侦察、弱口令爆破、SQL 注入、Bot Token 接管、直调接口、一键接管链条。
- 这些属高风险/需登录态能力，手机版不做入口，避免误触。

## 三、构建（全程离线，不依赖 Gradle）

工具链沿用本机：`D:\TOOL\Android\Sdk`（build-tools 35.0.0 / android-35）、`D:\TOOL\jdk`。

```powershell
cd E:\new-address\19个人信息\osint-mobile
python build.py
```

流程：aapt2 compile/link → javac（1.8）→ d8 → zipalign → apksigner 签名。

> 本机 aapt2 打不开含中文的父目录路径，脚本会先把源码/资源/清单复制到
> ASCII 临时暂存目录完成编译签名，再把 `OsintMobile.apk` 拷回本目录；无需手动处理。

## 四、安装

- 自签名开发包（签名库 `osint-mobile.jks`，口令 `123456`，仅自用）。
- 数据线：`adb install -r OsintMobile.apk`；或手机文件管理里点 APK 安装，允许外部来源。

## 五、网络与权限

- 仅申请 `INTERNET` 权限，无存储/定位权限。
- 默认地址 `127.0.0.1:3999` 只适合同机模拟器场景；**真机访问局域网后端时**，需要：
  1. 后端把监听地址从回环改到网卡（当前 `server/index.js` 绑 `127.0.0.1`，`security.loopbackOnly=true`）；
  2. 后端 Origin 白名单放开手机端来源（当前 `corsSafe` 仅放行回环 Origin；原生 `HttpURLConnection` 不带 Origin 头，可绕过浏览器 Origin 校验，但回环绑定本身仍需放开）。
- 境外数据源所需代理在后端配置，手机端不直接配代理。

## 六、已验证（离线实跑）

- `build.py` 构建退出码 0；`apksigner verify` 通过并打印证书。
- 清单：包名 `com.osint.mobile`，versionCode `1`，versionName `0.2.0`，minSdk 29 / targetSdk 34，
  权限 `INTERNET`，启动器 `com.osint.mobile.MainActivity`，label「OSINT聚合」。
- `classes.dex` 内含 `MainActivity`、`Api` 两类，接口路径 `/api/scan`、`/api/batch`、
  `/api/history`、`/api/quick/targets`、`/api/health` 均在 dex 中命中。

## 七、尚未实机验证（需要手机/模拟器或真实后端）

- 真机安装后的界面排版、输入与点击交互。
- 与真实后端的联网联调、结果渲染、历史/数据源加载。
- 局域网跨设备访问是否被后端回环绑定 / Origin 策略拦截。

## 八、目录

```
AndroidManifest.xml                  清单（包名/版本/权限/启动 Activity）
build.py                             离线构建脚本（ASCII 暂存规避中文路径）
src/com/osint/mobile/Api.java        HTTP 客户端（HttpURLConnection + org.json）
src/com/osint/mobile/MainActivity.java  界面与各接口对接
res/mipmap-*/                        图标（复用桌面爬虫包资源）
osint-mobile.jks                     自签名密钥库（首次构建生成）
OsintMobile.apk                      最终产物
```
