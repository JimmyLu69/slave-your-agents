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

## 同时管理多个真实会话

按 **Tab → ＋ 新任务**，选择目录和 Agent 后派发。第一名员工工作期间，可以重复这一步创建并行会话。一个服务最多保留 60 条办公室会话，包括已完成但尚未关闭的会话。实际并发取决于本机资源和服务商额度。

- 按工作目录分组。可以同时给同一项目的 Codex 和 Claude 派单，也能对不同项目分别派单。Alex 负责主目录的一条会话，其他运行中的任务分配给普通员工。选中另一条会话不会让 Alex 改接那条任务。
- 在列表中选中会话，或走到对应员工旁按 **E**。中断、继续、追加、草稿和输出都按会话区分。点击「继续」发送「继续干活」。已停止或完成的会话也可以直接追加新要求。中断会取消该会话尚未执行的排队指令。
- 同项目共享磁盘文件和 Git 改动。会话日志独立，项目文件预览无法可靠区分同时写文件的多个进程。需要严格隔离时可把不同的 Git worktree 分别作为工作目录。
- 刷新页面会从服务恢复会话。关闭面板不影响运行。任务结束后可以关闭会话，释放进程。关闭服务会丢失办公室内存中的会话列表与临时线程。CLI 自己的本机记录仍由对应工具管理。

可在启动时明确指定多个可信目录。第一个目录用于 Alex 和默认游戏墙。

```sh
node launch.mjs --project="/path/to/game" --project="/path/to/site"
```

### 自动发现与控制权限

每隔约 5 秒同步本机活动。通过真实工作目录区分同名项目。自动发现的目录不会自动成为可派单目录。

| 标记 | 行为 |
| --- | --- |
| #编号 | 办公室派发，独立任务和日志，可中断、继续、追加 |
| 联动 | 通过已有 Codex app-server 控制套接字找到的运行中会话。对原线程操作，发送前重新核对轮次。线程仍在原服务内加载时可继续 |
| 只读 | 只有元数据，或原应用没有提供控制连接。显示模型、项目和活动状态，不会尝试终止外部进程 |

Codex 从 `CODEX_HOME/sessions`（默认 `~/.codex/sessions`）读取最近 15 分钟有更新的会话生命周期标记。Claude 从 `CLAUDE_CONFIG_DIR/sessions`（默认 `~/.claude/sessions`）读取状态并检查进程存活。没有兼容状态文件、长时间无更新或缺少结束事件时可能漏报或暂时误报。外部对话正文不发给浏览器。不会自动启动守护进程或开启远程控制。设置 `SYA_ACTIVITY=off` 可关闭外部发现和联动。Antigravity 和 DeepSeek 仅跟踪由本服务发起的会话。

## 在办公室能做什么

- 五个工作室、60 个席位。按项目动态安排座位，不同 Agent 可坐在同一个项目组。工号、模型、项目与当前任务显示在头顶。外部会话只显示状态，不把私有提示词用作标签。
- 按 Tab 或找 Alex 打开真实派单面板。模拟员工的派单仅改变办公室场景。
- 按 I 查看工作输出、图片和代码，或在派单面板查看整个工作区的 Git 差异。保存到本机的浏览器数据不会跨设备同步。
- 在当前项目生成 `play/index.html`，用相对路径引用该目录内的资源。走到当前项目的试玩墙按 E 进入游戏。部分已有游戏也能在成果页绑定其他端口的 localhost / 127.0.0.1 HTTP 地址。没有本机构建时展示内置飞行小游戏。游戏可向父页面发送字符串 `exit-play` 返回，也可用关闭按钮。
- 可选择五套办公桌、查看多屏工位和机箱、打开抽屉、操作饮水机和咖啡机、跑步机、九种重量的哑铃、休息室与卫浴。窗景按本地时间变化。黑胶播放器的桌面媒体控制依赖 Windows 和播放器支持。
- 使用 GTK 的车手头部、观众头部和发型、三套服装、双手和鞋。肢体、手指和躯干按动作分别驱动。保留高精度服装网格，远处的头部使用 GTK 原生分级细节。未附私有工作区、缓存、账号信息和本机专用录音。

![GTK 人物第三人称动作检查](gtk-office.jpg)

## 四种接入方式

| 选择 | 本机准备 | 可用能力 |
| --- | --- | --- |
| Codex | 安装 [Codex CLI](https://developers.openai.com/codex/cli/) 并登录 | app-server 独立会话，派单、追加、中断、继续、查验 |
| Claude | 安装并登录 [Claude Code](https://code.claude.com/docs/en/cli-reference) | 使用独立会话 ID 和 --resume，中断、继续、排队追加 |
| Antigravity | 安装并登录 [agy CLI](https://antigravity.google/docs/cli/headless/) | 独立 agy 进程，按 conversation_id 续接，中断、排队追加 |
| DS · DeepSeek | 在启动进程中设置 [DEEPSEEK_API_KEY](https://api-docs.deepseek.com/) | 每条会话独立保留近期上下文，支持中断与排队追加。只发送会话文本，无项目文件工具。可用 DEEPSEEK_MODEL 指定账户可用的模型 |

如果 CLI 在第一次回复前被中断，可能没有可续接的原生会话。Antigravity 缺失会话 ID 或 Codex 进程断开时，使用当前会话的近期记录重新建立上下文。

无需配置 Agent 也可漫游、使用模拟员工、预览游戏。检测到 CLI 只代表可找到可执行文件，不验证账号、额度或工具写入权限。支持在 PATH 或 ~/.local/bin 中发现工具。可用 SYA_CODEX_BIN、SYA_CLAUDE_BIN、SYA_AGY_BIN 指定原生可执行文件的绝对路径。Windows 使用 .exe，不执行 .cmd 和 PowerShell 包装脚本。调整后重启服务。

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

包含虚构的武器、命中和返岗演示。直接命中 Alex 会对他当前的 Codex 会话发送「继续干活」，可能引起额外调用。不会对外部会话自动发送指令。「督促干活」只填入草稿。

游戏墙为 play/ 使用独立回环端口与受限 iframe。不要将密钥或私有文件放入 play/。第三方本地游戏可能不允许嵌入。

## 测试与许可

运行 `npm test` 验证 GTK 模型及骨骼索引、三会话并行派单、轮次校验、队列取消、外部控制协议、项目隔离和试玩墙。测试不需要 Agent 登录，不向模型发送请求。安装了 Edge 时运行 `npm run test:browser` 验证三会话的工位、面板操作和页面刷新。可设置 `SYA_BROWSER=chrome` 选择 Chrome。

原始代码采用 [MIT](LICENSE)。照片、纹理、动作数据、GTK 模型、手部网格和字体分别遵循[素材说明](SCENE-CREDITS.md)中的条款。
