# wechat-ide-cli

一个命令入口 `wechatide`，用来把原生微信小程序或 uni-app 微信端工程送进**真正的微信开发者工具**。不预设端口，不把 H5 当作小程序，不会因为你说“预览”就上传代码。

## 第一次使用

需要 Node.js 18+。要使用模拟器、生成扫码预览或上传开发版本，还需要本机安装微信开发者工具、登录有对应权限的账号。uni-app 使用项目自己的依赖和构建脚本；本工具不会替你安装依赖。

在本仓库运行：

```sh
node ./scripts/install-shim.mjs
```

若返回 `inPath: false`，把返回的 `targetDir` 加到用户 PATH，重开终端。生成的启动器指向这个仓库，移动仓库后要重装。也可以不安装，直接以 `node /path/to/wechat-ide-cli/bin/wechatide.mjs` 代替下文的 `wechatide`。

**接着在小程序项目根目录运行这一条：**

```sh
wechatide miniapp dev
```

原生工程确认导入目录后开模拟器；uni-app 按声明的脚本构建微信端产物，再打开它。只想打开已有产物、不要重编时用 `wechatide miniapp preview`。所有操作都可以用 `--project "<项目目录>"` 指定项目，不要求切换目录。

## 按目的选命令

| 想做什么 | 在项目目录执行 | 怎么算成功 |
| --- | --- | --- |
| 环境诊断 / 识别工程 | `wechatide miniapp doctor` / `wechatide miniapp inspect` | 查看报告；不会据此宣称页面已运行 |
| 只构建 | `wechatide miniapp build` | uni-app 构建并校验产物；原生工程校验现有包结构 |
| 开发时持续编译 | `wechatide miniapp dev --watch` | uni-app 开发构建就绪后开模拟器；保留当前终端，结束时 Ctrl+C |
| 打开已有包 | `wechatide miniapp preview` | 官方桌面 CLI 接受开窗请求，不证明首屏渲染或业务功能正常 |
| 核对导入结构 | `wechatide miniapp verify` | 检查实际产物的项目配置与入口，不启动或测试界面 |
| 让手机扫码 | `wechatide miniapp qr --out "../preview.png"` | 指定导入目录**外**、父目录已存在的新 PNG 路径（`--out` 相对于当前终端目录）；不覆盖文件，也不上传开发版 |
| 准备上传 | `wechatide miniapp release-plan --version 1.2.3 --desc "修复首页空态"` | 生成本次计划，**不上传** |

uni-app 默认一次性构建走 `build:mp-weixin`，监听使用 `dev:mp-weixin`。项目约定不同，用 `--script <已声明的脚本名>`，不要临时拼一条构建命令。解析到多个候选产物时，明确传 `--artifact "dist/dev/mp-weixin"` 或 `--artifact "dist/build/mp-weixin"`；路径相对于项目。不要把开发包冒充发布包，也不要在运行失败后悄悄打开旧包。

## AI 接入

只有一个原创 [微信小程序全生命周期 skill](skills/wechat-miniapp-lifecycle/SKILL.md)。把整个 `skills/wechat-miniapp-lifecycle/` 安装到客户端支持的 skills 目录。原来安装过 `wechat-local-simulator` 的客户端应**替换旧 skill**，不要同时保留两份入口。客户端共用一个物理目录时只需更新一次。CLI 和 skill 独立于 IDE 更新，不改写腾讯安装目录。

可直接交给 AI 的任务：“把这个项目在本机微信模拟器打开，不生成二维码”；或“给我看这个版本的上传计划，不要上传”。生命周期子命令默认输出 JSON，也接受显式 `--json`。`wechatide miniapp help` 返回当前动作和参数表。成功时读取 `data`；失败时读取 `error.code` 和 `error.message`。同时检查退出码、`schemaVersion` 和 `ok`，不要用终端有输出代替结果判定。

判断证据：`doctor` 看 `data.desktopCliLocated`（不查账号）；`inspect` 看 `data.kind`；`verify` 看 `data.structureVerified`；`preview` 看 `data.openRequestAccepted`；`qr` 看 `data.qrImageCreated`。这几个字段不能替代 `runtimeVerified` 或手机上的实测。

| 停在哪里 | 正确处理 |
| --- | --- |
| 找不到 `wechatide` 或官方桌面 CLI | 先核对启动器 PATH；运行 `wechatide --cli-help` 与环境诊断。安装路径非常规时，用 `wechatide --cli-set-root "<IDE安装目录>"` |
| `NO_ARTIFACT` / `AMBIGUOUS_ARTIFACT` / `ARTIFACT_INCOMPLETE` | 指向具体小程序，检查 `project.config.json` 及其 `miniprogramRoot` 下的 `app.json` 或 `game.json`；不要把 uni-app 源码目录强行传给 IDE |
| `PACKAGE_MANAGER_AMBIGUOUS` / `SCRIPT_NOT_DECLARED` | 核对 npm / pnpm / yarn 锁文件与 `packageManager` 是否一致，或显式选定已声明的脚本；不要替用户删锁文件、切换包管理器或猜测构建命令 |
| 官方工具要登录、授权或打开服务端口 | 向有权限的用户说明缺少哪一项，不修改安全设置、不代输凭证、不循环重试 |
| 模拟器已打开但页面异常 | 报告“已开窗”，再按需检查实际页面和对应日志；不要把包结构检查当作渲染测试 |

## 从上传到上架

1. 用发布构建产物运行 `release-plan`，核对项目、AppID、版本、说明和产物摘要。计划并非用户授权。
   uni-app 自动上传只接受标准发布输出 `dist/build/mp-weixin`；自定义发布布局需人工核对。预检拒绝无格式有效 AppID、已知 dev 输出、私有 IDE 配置、密钥文件或含符号链接的非干净包。请准备独立的干净发布目录，不要为通过检查而删源码中的配置，也不要向聊天或仓库提供密钥。
2. 用户明确同意把**这份产物**上传到**这个小程序**的开发版本后，使用相同参数及计划返回的 `planId`：
   ```sh
   wechatide miniapp upload --version 1.2.3 --desc "修复首页空态" --confirm "<planId>"
   ```
   若生成计划时指定了 `--project` 或 `--artifact`，两次保持一致。文件、版本、说明变更就重新生成与核对计划。上传结果不确定时，先到后台核对开发版本，不盲目重传。
3. **上传开发版本 ≠ 设为体验版 ≠ 提交审核 ≠ 发布上线**。本工具不代办后三项。由有相应权限的人进入[微信公众平台](https://mp.weixin.qq.com/)的版本管理，核对开发版本，按需设置体验版或提交审核；审核通过后再决定发布。最终状态以平台为准。

需要实际设备或在线账号的操作，请以本机/本账号实际结果为准。离线测试、`--dry-run`、开窗回执都不能证明已扫码、审核通过或上线。

## 兼容性与开源范围

- 旧的 `wechatide --cli-open-simulator "<目录>" [--dry-run]` 和 `--cli-*` 管理参数继续可用。原官方 Agent 命令仍可由 `wechatide -c <客户端名> …` 透传；检查其协议的返回值，即使退出码为 0 也可能出现 `ok:false`。
- 新的项目工作流只使用 `wechatide miniapp …`；安装目录的 `wechatidecli.cmd` 不是本包装器。Windows 与 macOS 走各自官方桌面 CLI；能否运行 IDE 还取决于本地安装、登录和权限。
- 本仓库的原创 CLI 与工作流按 [MIT](LICENSE) 分发。**不包含、不重新授权**微信开发者工具、腾讯官方 skill 或 uni-app。它们由各自上游提供：[微信开发者工具命令行](https://developers.weixin.qq.com/miniprogram/dev/devtools/cli.html) · [uni-app CLI](https://uniapp.dcloud.net.cn/quickstart-cli.html)。
