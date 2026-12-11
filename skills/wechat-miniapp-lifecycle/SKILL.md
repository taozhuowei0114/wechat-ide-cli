---
name: wechat-miniapp-lifecycle
description: Use wechatide to build, open, and verify native WeChat mini programs and uni-app WeChat targets, create device preview QR codes, and prepare authorized development-version uploads. Use for 小程序开发、模拟器预览、真机扫码、上传及上架交接.
---

# 微信小程序开发与交付

只使用 `wechatide miniapp <动作> --project "<项目目录>" --json` 作为本工作流入口。不自行寻找 IDE 内部命令、推断端口、传客户端标识、修改 AppID 或调整安全设置。

| 用户要什么 | 如何执行 |
| --- | --- |
| 在模拟器开发/预览源码 | `dev`。原生项目校验并打开；uni-app 用项目声明的一次性微信端构建。明确需要持续开发才用 `dev --watch`；这是前台监听，交接时说明谁负责终止 |
| 仅打开已经构建的产物 | `preview`；有多个候选时用 `--artifact <项目内路径>`，不要猜。仅构建用 `build` |
| 检查环境、识别工程、检查包 | 按目的用 `doctor`、`inspect`、`verify`。不要把三个检查机械地加到每次开窗前 |
| 手机扫码预览 | 仅在明确要求真机扫码时用 `qr --out "<导入目录外的新文件.png>"`（父目录必须存在，路径相对于当前终端目录）；不把二维码当作上传、真机调试会话或已在手机上验证 |
| 准备发布/上传 | 先 `release-plan --version <x.y.z> --desc "<说明>"`；向用户展示对象、版本、产物和摘要。确认范围后才可上传，见下方门禁 |

默认项目是当前目录。参数不确定时查 `wechatide miniapp help` 的 `data.flags`。读一次返回：生命周期协议为 `schemaVersion: 1`，同时检查退出码和 `ok`；成功读 `data`，失败读 `error.code` 与 `error.message`。没有有效响应或契约版本不认识，就不判成功。不要用新的命令“碰碰运气”。

- uni-app：依赖必须已就绪；使用一致的项目锁文件和已声明的构建脚本。特殊脚本用 `--script <name>`；自定义输出用 `--artifact`。构建失败不回退到旧包；不要替用户删锁文件或改依赖。
- 项目结构或选包失败：核对 `project.config.json`、`miniprogramRoot`、`app.json`/`game.json`；多项目仓库选到具体项目。声明“模拟器已渲染/功能正常”前要有相应观察，不能仅凭开窗回执、结构检查或 dry-run。
- 登录/授权失败：报告官方工具要求的人工动作并停在当前环节。不要读取、展示或写入账号私钥；不要自行放开服务端口。
- 只有在目标 AppID、版本、说明、产物及**上传开发版本**范围都经用户确认后，使用同一组参数执行 `upload --version <x.y.z> --desc "<说明>" --confirm <planId>`。内容变化要重新规划；传输结果不确定先核对后台，不自动重传。完成只报告开发版本上传，不报告已上架。
- 体验版、提审与上线没有此工作流的自动执行命令。把准确的 AppID、版本、开发版状态和下一步交给[微信公众平台](https://mp.weixin.qq.com/)有相应权限的人处理；不得以“发布”笼统授权替代提审/正式发布，也不提供未经验证的 CI 私钥、第三方平台流程或账号能力。
