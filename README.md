# wechat-ide-cli

> 零依赖、为 AI Agent 而生的微信开发者工具（`wechatide`）跨 Shell CLI 包装器。

![Version](https://img.shields.io/badge/version-1.0.0-blue)
![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-blue)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS-lightgrey)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

---

## 快速开始

把下面这段提示词直接复制给任意 AI Agent（Claude Code、Antigravity、Cursor、Codex 等），即可一键完成部署与接入：

```text
请帮我部署 wechat-ide-cli：在项目根目录运行 `node ./scripts/install-shim.mjs` 安装全局 wechatide 命令，并用 `wechatide --cli-doctor` 验证通过。然后检查本机是否已安装微信官方 wechatide-skill：已安装则直接通过 `wechatide` 调用；未安装则运行 `wechatide -c <你的名称> check_wechatide_status --skill-version 0.0.0` 获取 skillPath 导入官方 skill，或在全局 AGENTS.md 中补充“操作微信开发者工具时直接使用全局 wechatide CLI（先跑 --cli-doctor 与 --help）”的说明。
```

手动安装（需 Node.js >= 18 与微信开发者工具 2.02+）：

```powershell
node ./scripts/install-shim.mjs
wechatide --cli-doctor
```

---

## 为什么使用这个项目？

微信开发者工具 2.02+ 已原生内置 `wechatide` CLI（涵盖开窗、预览、截图、自动化、日志、云开发等 40+ AI 工具），无需再部署重型 MCP Server。但在 Windows 下直接让 AI 调用原生 `wechatide` 经常卡在环境问题上：

- **PowerShell / CMD 弹窗阻断**：无后缀的 `~/.local/bin/wechatide`（`#!/bin/bash`）无法被 Windows 直接执行，命令行静默无返回并弹出应用选择框，直接打断 AI 自动化流程：

  <img src="./assets/windows-open-with-wechatide.jpg" alt="Windows 弹出选择应用以打开 wechatide 对话框" width="320" />

- **空格路径被截断**：默认安装路径 `C:\Program Files (x86)\Tencent\微信web开发者工具\wechatide.cmd` 在 `cmd.exe` / `spawnSync` 中未加引号时会报错 `'C:\Program' 不是内部或外部命令`。
- **升级覆盖风险**：直接改官方 `wechatide-skill` 写死路径，工具一升级就会被覆盖。

安装 `wechat-ide-cli` 后，PowerShell、CMD、Git Bash 和任意 AI Agent 统一直接敲 `wechatide` 即可无缝调用。

---

## 实现方式

本质上就是一个**零第三方依赖的 Node.js 透明 CLI 包装器**（对外仅依赖本地微信开发者工具）：

1. **自动定位**：按 `WECHATIDE_BIN` / `WECHAT_DEVTOOLS_ROOT` → `~/.wechat-ide-cli.json` → 常见默认路径 → Windows 注册表顺序自动找到 `wechatide.cmd`（或 macOS `wechatide`）。
2. **安全透传**：统一处理 Windows 空格/中文路径转义，原样透传所有参数与输出，**不绑定微信开发者工具版本**，未来版本自动兼容。
3. **跨 Shell 入口**：一键向 `~/.local/bin` 写入 `wechatide.cmd`（PowerShell/CMD）和 `wechatide`（Git Bash）。

附：包装器内置 4 个管理参数（均以 `--cli-*` 开头，不与官方命令冲突）：

```powershell
wechatide --cli-doctor              # 环境与 IDE 可用性自检
wechatide --cli-where               # 查看定位到的 wechatide 路径
wechatide --cli-set-root "<dir>"    # 手动指定微信开发者工具目录
wechatide --cli-set-client <name>   # 可选设置默认 -c <clientName>
```

---

## 开源声明

本项目基于 [MIT License](./LICENSE) 开源，欢迎自由使用、修改与分发。
