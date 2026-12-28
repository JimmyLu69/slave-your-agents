# Slave Your Agents

一个用 Three.js 和 Node.js 构建的本地 3D 办公室。走到工位旁看任务、给本机 Agent 派单、检查产物，再从项目墙进入正在开发的网页游戏。

![公开版办公室实机画面](office.jpg)

## 启动

需要 Node.js 20 或更高版本、npm、支持 WebGL 2 的桌面浏览器。安装依赖需联网。Windows 解压后双击 `Start.cmd`，其他平台使用终端。

```sh
git clone https://github.com/JimmyLu69/slave-your-agents.git
cd slave-your-agents
node launch.mjs
```

启动器执行锁定版本的 `npm ci --ignore-scripts`，探测工具，建立本地工作目录并尝试打开 http://127.0.0.1:4322/ 。使用 `node launch.mjs --no-open` 可关闭自动打开浏览器。按 Ctrl+C 停止服务。端口被占用时可设置环境变量 `SYA_PORT`。

默认任务目录是未纳入版本控制的 `studio/`。想使用自己的仓库，先退出服务，再运行 `node launch.mjs --project="/path/to/trusted/project"`。建议先在空目录体验。程序不需要管理员权限。

### 给安装 Agent 的提示词

> 请把 https://github.com/JimmyLu69/slave-your-agents 克隆到一个新的本地目录，先阅读 README.md 和 package.json。检查 Node.js 版本至少为 20，确认 npm 可用。在仓库中运行 node launch.mjs，保持服务运行并打开它打印的本机地址。若 4322 被占用，在当前进程设置 SYA_PORT 为一个空闲端口再启动。核对办公室能加载、Tab 的四个选项和游戏墙可用，报告检测到的 Agent 和本机地址。首次用默认 studio，不覆盖已有项目、不读取或输出密钥、不自动派单，也不要修改已有 Agent 的权限或登录状态。

## 在办公室能做什么

- 五个工作室、60 个席位。按项目动态安排座位，不同 Agent 可坐在同一个项目组。工号、模型、项目与当前任务显示在头顶。外部会话只显示状态，不把私有提示词用作标签。
- 按 Tab 或找 Alex 打开真实派单面板。一个办公室服务同时管理一个直接派发的任务。其他席位为模拟员工或已探测到的外部活动，模拟对话和停止不会控制真实外部进程。
- 按 I 查看工作输出、图片和代码，或在派单面板查看整个工作区的 Git 差异。保存到本机的浏览器数据不会跨设备同步。
- 在当前项目生成 `play/index.html`，用相对路径引用该目录内的资源。走到当前项目的试玩墙按 E 进入游戏。部分已有游戏也能在成果页绑定其他端口的 localhost / 127.0.0.1 HTTP 地址。没有本机构建时展示内置飞行小游戏。游戏可向父页面发送字符串 `exit-play` 返回，也可用关闭按钮。
- 可选择五套办公桌、查看多屏工位和机箱、打开抽屉、操作饮水机和咖啡机、跑步机、九种重量的哑铃、休息室与卫浴。窗景按本地时间变化。黑胶播放器的桌面媒体控制依赖 Windows 和播放器支持。
- 使用 GTK 的车手头部、观众头部和发型、三套服装、双手和鞋。肢体、手指和躯干按动作分别驱动。保留高精度服装网格，远处的头部使用 GTK 原生分级细节。未附私有工作区、缓存、账号信息和本机专用录音。

![GTK 人物第三人称动作检查](gtk-office.jpg)

## 四种接入方式

| 选择 | 本机准备 | 可用能力 |
| --- | --- | --- |
| Codex | 安装 [Codex CLI](https://developers.openai.com/codex/cli/) 并登录 | app-server 独立会话，派单、追加、中断、继续、查验 |
| Claude | 安装并登录 [Claude Code](https://code.claude.com/docs/en/cli-reference) | 调用 claude -p 执行单次任务，输出与中断 |
| Antigravity | 安装并登录 [agy CLI](https://antigravity.google/docs/cli/headless/) | 调用 agy -p 执行单次任务，输出与中断 |
| DS · DeepSeek | 在启动进程中设置 [DEEPSEEK_API_KEY](https://api-docs.deepseek.com/) | 直接请求对话 API。只发送输入文本，无项目文件工具。可用 DEEPSEEK_MODEL 指定账户可用的模型 |

无需配置 Agent 也可漫游、使用模拟员工、预览游戏。检测到 CLI 只代表可找到可执行文件，不验证账号、额度或工具写入权限。支持在 PATH 或 ~/.local/bin 中发现工具。可用 SYA_CODEX_BIN、SYA_CLAUDE_BIN、SYA_AGY_BIN 指定原生可执行文件的绝对路径。Windows 使用 .exe，不执行 .cmd 和 PowerShell 包装脚本。调整后重启服务。

如果本机提供兼容的 Codex 或 Claude 会话元数据，办公室会定期读取活跃状态、模型标识和项目目录名。不会接管这些外部会话。设置 SYA_ACTIVITY=off 可关闭扫描。Antigravity 和 DeepSeek 的外部会话不会自动挂入办公室。

## 操作

| 快捷键 | 动作 |
| --- | --- |
| WASD / Shift / C / 空格 | 移动、跑步、蹲下、跳跃 |
| V / 鼠标中键拖动 | 切换视角、第三人称环绕 |
| E / Tab / I | 场景交互、真实派单、查看成果 |
| M / N / B | 导航、切换员工标签、按工号选桌 |
| F / H / Esc | 近看机箱、检视、释放鼠标或退出面板 |

## 隐私和安全

只监听 IPv4 回环地址。不要把端口映射到公网。派单可能消耗模型额度、运行命令或修改项目，停止不会回滚。Codex 使用 workspace-write、approvalPolicy=never。Claude 与 agy 继承本机工具配置。服务以本机用户身份运行，仅用于可信项目。避免在共享电脑、录屏或直播中展示工作区、日志、文件、项目名称或密钥。

包含虚构的武器、命中和返岗演示。命中 Alex 或点击「督促干活」时，如果办公室已有可继续的 Codex 会话，会真的向它发送「继续干活」，可能引起额外调用。没有会话时不会自行新建任务。

游戏墙为 play/ 使用独立回环端口与受限 iframe。不要将密钥或私有文件放入 play/。第三方本地游戏可能不允许嵌入。

## 测试与许可

运行 `npm test` 验证 GTK 模型及骨骼索引、模拟派单、中断、会话元数据和试玩墙。测试不需要 Agent 登录，不向模型发送请求。

原始代码采用 [MIT](LICENSE)。照片、纹理、动作数据、GTK 模型、手部网格和字体分别遵循[素材说明](SCENE-CREDITS.md)中的条款。
