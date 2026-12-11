---
name: wechat-local-simulator
description: Open an existing or compiled WeChat mini program or game in the local WeChat DevTools simulator. Use for “打开模拟器/本地预览”, not for QR previews, uploads, or IDE automation.
---

# 本地微信模拟器

1. 选择导入目录：必须有 `project.config.json`，且其 `miniprogramRoot`（缺省为当前目录）里有 `app.json`；小游戏为 `game.json`。原生项目根目录可能就是正确位置。UniApp 源码通常不能直接导入：缺产物时先按项目已声明的构建命令生成；有 `dist/build/mp-weixin` 和 `dist/dev/mp-weixin` 两套时明确指定所需目录，不能选一个假装是另一个。
2. 有本项目包装器时调用 `wechatide --cli-open-simulator "<导入目录或项目目录>"`。附加 `--dry-run` 可只核对路径/参数，不会启动、编译或验证界面。Windows 下直接调用腾讯自带桌面 CLI 的等价命令（用本机实际安装路径）：
   ```powershell
   & 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat' open --project 'D:\示例 工程\dist\build\mp-weixin'
   ```
   不固定 `--port`，不注入 `-c`，不关闭现有 IDE。若暂时打印 “IDE may already started at port …, trying to connect”，等命令结束：最终成功提示和退出码 0 表示接收了打开请求；需要声称界面已就绪时，再核对目标项目窗口和模拟器。不会据此宣称运行时功能正常。
3. 调用的是官方 **Agent** 工具（例如 `wechatide -c Antigravity open_project_window --project "<导入目录>"`）时，遵守其原有登录/授权门禁；除进程退出码外，还要解析结构化回复。`ok:false` 即失败，即使退出码为 0；`PROJECT_CONFIG_JSON_ERROR` 先核对传入的实际包目录，不要因此改 AppID、放开服务端口或改安全设置。不要记录或读取 token。
4. 仅在明确需要真机扫码/二维码时使用官方 `preview`；上传是另一项操作。普通本地开窗不生成二维码、不上传、不自动重启 IDE，也不把 H5 页面当成模拟器。
