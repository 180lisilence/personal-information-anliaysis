# ADR-0001：Electron + Express + 插件化扫描器架构

## 状态
已采纳（v0.2.0）

## 背景
桌面客户端需要同时提供图形界面与本地数据聚合能力，数据源类型多（离线解析、公开在线源、配置化接口、机器人查询），后续还会持续新增数据源。

## 决策
- **外壳**：Electron 负责窗口与打包，主进程拉起本地后端。
- **后端**：Node + Express，监听回环地址，通过 HTTP 对内提供接口。
- **数据源**：统一 `Scanner` 插件接口（`canHandle` / `scan` / `healthCheck`），放入 `src/scanners/` 启动自动加载。
- **前端**：单页 `renderer/index.html`，通过 fetch 调用本地后端。

## 理由
- 界面与后端解耦，后端可独立以 `npm run server` 启动与测试。
- 新增数据源只需实现插件接口，不改核心聚合链路。
- 复用成熟 Electron 打包生态，产出 Windows 安装包与免安装版。

## 备选方案
- 纯 Python + PyQt：放弃 Node 生态与现有 Electron 打包链路。
- 浏览器纯前端：无法安全持有本地配置与代理能力。

## 后果
- 需维护 Electron 与 Node 两套运行时版本约束。
- 插件必须遵守统一返回结构（`source/valid/data/error`），否则聚合层无法归集。
