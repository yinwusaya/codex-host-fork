# CodexHost Fork

这是 [CodexHost](https://github.com/BytePioneer-AI/codex-host) 的个人维护分支。CodexHost 将 Codex、Claude Code 等编码代理集中到一个工作台，支持独立桌面端、官方 Codex Desktop 增强模式和 Web，以及跨设备访问、任务委派和会话交接。

[下载 fork 发行版](https://github.com/yinwusaya/codex-host-fork/releases/latest) · [项目文档](docs/index.md) · [上游 README](https://github.com/BytePioneer-AI/codex-host#readme)

## 与上游的差异

| 范围 | Fork 的改动 |
| --- | --- |
| Web 登录 | 支持可选的[认证提供方](docs/product/web-auth-providers.md)，可为设备提供 HTTPS 浏览器登录会话。未启用时保留原有登录方式。 |
| 远程 Codex 权限 | 官方 Codex Desktop 增强模式为已有远程会话提供权限入口。CH Desktop 和 Web 的修复从 `v0.32.3` 起提供：已有会话可切换权限，新建会话可在首次发送前选择；未选择时保留原默认权限。 |
| Windows 启动 | 启动 Web 和后台 Host 时保留显式指定的 Node.js 路径。 |
| 发行与更新 | 只发布 Windows、Linux 的 x64 和 ARM64 产物，不向 npm 公共仓库发布 fork。内置更新从 fork 的 GitHub Releases 下载并校验安装包，不回退到上游。 |

`upstream-sync` 跟踪上游，`dev` 用于集成，`main` 是正式发行分支。详见 [fork 发布与更新规则](docs/operations/fork-releases.md)。

## 安装与更新

**Windows：**从 [fork Releases](https://github.com/yinwusaya/codex-host-fork/releases/latest) 下载与你的架构匹配的 `.exe`。已安装 fork 时，可用 `codexhost update`，也可用新版安装包覆盖安装。

**Linux：**用 Node.js 22.19+（22.x）或 24.x，把下面的 `version` 改为下载页上的目标版本。保持安装前缀不变：

```bash
version=0.32.2
npm install --global --prefix "$HOME/.local/share/codexhost" \
  "https://github.com/yinwusaya/codex-host-fork/releases/download/v${version}/codexhost-cli-${version}.tgz"
```

首次安装后，用 `~/.local/share/codexhost/bin/codexhost` 运行，或将该目录加入 `PATH`。不要用 `npm install -g @codexhost/cli` 安装本 fork，那会安装上游发行版。

```bash
codexhost app      # 打开 CH Desktop，无需官方 Codex Desktop
codexhost web      # 启动 Web 界面
codexhost status   # 查看 Host 和 Web 版本
codexhost update   # 更新已安装的 fork
```

## 开发

需要 Node.js 22.19+（22.x）或 24.x，以及 Rust。仅开发官方 Codex Desktop 增强模式时才需要安装官方客户端。

```bash
git clone https://github.com/yinwusaya/codex-host-fork.git
cd codex-host-fork
npm ci
npm run start:app   # CH Desktop
npm run start:web   # Web 开发模式
npm start          # 官方 Codex Desktop 增强模式
```

更多说明：[远程主机与任务委派](docs/product/multi-remote-peers.md) · [故障诊断](docs/operations/codexhost-console.md) · [贡献指南](CONTRIBUTING.md)。

## 致谢与许可

感谢 [CodexHost 上游及其贡献者](https://github.com/BytePioneer-AI/codex-host/graphs/contributors)。本项目使用 [LGPL-3.0](LICENSE)。
