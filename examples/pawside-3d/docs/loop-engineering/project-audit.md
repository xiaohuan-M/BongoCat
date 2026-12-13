# Pawside 工程审查与可复现基线

## 仓库与范围

`xiaohuan-M/BongoCat` 的默认分支为 `master`。根 README 介绍的是上游 ayangweb/BongoCat 的 Rust、GPUI 与 Live2D 桌宠。本次产品是 `feat/pawside-3d-companion` 分支下的 [examples/pawside-3d](https://github.com/xiaohuan-M/BongoCat/tree/85de4d4807594ea191129deeae679facd66ed180/examples/pawside-3d)，使用独立的 Web 与 Electron 工程。所有路径和命令均相对此子目录。按根目录 AGENTS.md 和本次授权，改动限于产品子树，GitHub 仅作只读核对，未改仓库根目录、推送或发布，本轮不写发行日志。

[来源清单](provenance.json)记录了提交 `85de4d4807594ea191129deeae679facd66ed180`、76 个文件的 Git 对象摘要和三条历史记录。基线逐文件复核全部相符，包括动作系统、星落、桌面主进程、测试和构建脚本。`3025026` 引入星落与专注计时，`85de4d4` 加入三种性格与自主玩耍。子项目 package.json 仍为 2.4.0。旧源码归档只含 27 项测试，后续比较采用这份 GitHub 基线。核验范围限于清单，不能据此推断完整历史或线上部署状态。

## 运行结构

| 模块 | 职责与检查重点 |
| --- | --- |
| `web/index.html`、`web/studio.js` | 原生 HTML、CSS 和 JavaScript 组成工作室。输入、演示、收藏和桌面事件由宿主协调。角色与偏好保存在本机 localStorage。 |
| `web/motion.js`、`frame-loop.js` | Motion 维护按键、爪位、鼠标、睡眠与隐私状态。帧循环在输入时唤醒，页面隐藏、取帧或沉浸窗口打开时暂停工作室正常渲染。 |
| `web/looks.js`、`drawing.js` | 预设与外形参数共用。StudioView 分派到 Canvas 2D 原画、Three.js r160 立体场景和像素画。原画固定，后两者支持捏脸。 |
| `web/star/` | studio-view.js 将星落接入工作室与桌宠的 Motion。pet.js 驱动姿态，idle.js 依据性格和闲置状态选择八种玩法与打盹。独立页由 app.js 管理输入、声音和专注计时。星落使用 WebGL 2，初始化失败时工作室可返回原角色。 |

## 桌面与隐私

`desktop/main.cjs` 创建透明置顶小窗与工作室，共用 Web 入口。窗口启用沙箱、上下文隔离，关闭 Node 集成。preload.cjs 暴露限定接口，主进程核对消息来源与主框架。

- 工作室普通试打允许逐键反馈。遇到密码、一次性验证码或 `data-private` 标记时，清除动作和按键反馈并关闭沉浸窗口。安静模式、专注计时和系统减少动态效果会暂停自主玩耍。
- 系统监听默认关闭。启用后，外部应用的键盘活动每 400 毫秒最多发一个三档速度信号，不转发具体键名。鼠标另传归一化位置、按键掩码和滚轮步数。Windows 与 macOS 的密码焦点判断受权限和控件属性影响。Linux 使用匿名节奏。停用、挂起、锁屏和退出时停止监听。

## 基线复核

直接打开 `web/index.html` 或 `web/star/index.html` 即可体验。以下结果来自功能改动前的 GitHub 基线，使用 Node.js v24.24.0。

| 命令 | 实测结果 |
| --- | --- |
| `npm test` | 6 组测试文件共 55 项全部通过。覆盖旧动作与外形、星落运动、工作室、专注和自主行为。 |
| `npm run reference:check` | 墨爪、栗酥各通过 6 个动作检查点。回放依据录屏画面推定输入，仍需单独检查实际画面。 |
| `node tools/build-studio.cjs Pawside-Autonomy-Studio.html Pawside-Autonomy.html` | 分支原有脚本内联资源并把独立星落页嵌入工作室。两份输出分别为 2,836,888 和 843,784 字节，均与上次交付逐字节一致。 |

桌面开发按 README 使用 Node.js 22.12 以上，依次运行 `npm ci`、`node node_modules/electron/install.js`、`npm start`。锁文件指定 Electron 45.4.1 和 uiohook-napi 1.5.5。`npm run reference:frames -- ./frames` 可取帧。Node 测试使用模拟事件和时钟，目标平台的窗口、图形驱动和系统权限仍需实机验证。

## 打包与部署边界

[部署说明](../../DEPLOY.md)指定 Cloudflare Pages 的生产分支为上述产品分支，构建根目录为产品子目录，环境变量为 `SKIP_DEPENDENCY_INSTALL=1`。`npm run build:pages` 生成 `dist/`，含官网、`/studio/` 和下载服务。直接上传包可用 `python3 tools/package-cloudflare.py --out ./release` 生成。下载文件按 SHA-256 分目录，每片最多 16 MiB。

- 默认构建安装锁定的生产依赖，下载并校验 Windows x64 和 macOS ARM64 的 Electron，封装当前 desktop 和 web。Mac 便携包使用 `tools/start-portable-mac.command`，首次启动时在本地展开随包附带的运行时。
- 可选的 `--runtimes` 路径复用旧便携包，只更新 web、README 和 package.json，桌面代码及原生依赖沿用底包。源码 ZIP 的固定清单也未含新增的 docs 与 loop。此次仅核验离线 HTML 构建，未执行完整发布流程。
