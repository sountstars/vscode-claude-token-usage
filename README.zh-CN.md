<p align="center">
  <img src="media/icon.png" width="96" alt="Claude Token Usage 图标">
</p>

<h1 align="center">Claude Token Usage</h1>

<p align="center">
  把 <a href="https://claude.com/claude-code">Claude Code</a> 的 token 用量常驻在 VS Code 状态栏。<br>
  今日 · 当前 5 小时窗口 · 近 7 天 · 本月，点一下就切换。
</p>

<p align="center">
  <a href="https://github.com/sountstars/vscode-claude-token-usage/releases"><img alt="Release" src="https://img.shields.io/github/v/release/sountstars/vscode-claude-token-usage?color=C2593A"></a>
  <img alt="VS Code" src="https://img.shields.io/badge/VS%20Code-%E2%89%A5%201.80-007ACC">
  <img alt="依赖" src="https://img.shields.io/badge/dependencies-0-success">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>

<p align="center">
  <img src="media/preview.svg" alt="预览：状态栏、切换菜单与悬停明细" width="880">
</p>

## 为什么做这个

[`ccusage`](https://github.com/ryoppippi/ccusage) 很好用，但每次都要切出编辑器、等它把所有会话文件扫一遍（大账号要几十秒）。
这个插件把同样的数字放到你本来就在看的位置，并且跳过统计区间内没改动过的会话文件，刷新只要 1–3 秒。

## 功能

- **四种统计，点一下切换**：

  | 类型 | 状态栏显示 | 与之一致的命令 |
  |---|---|---|
  | 今日 | `今日 348.0M` | `ccusage daily` |
  | 5 小时窗口 | `5h 351.9M · 剩0h38m`（距重置） | `ccusage blocks --active` |
  | 近 7 天 | `7天 1.29B` | `ccusage daily --since <7 天前>` |
  | 本月 | `本月 2.24B` | `ccusage daily --since <1 日>` |

- **悬停看明细**：四种统计一起显示，外加当前类型的输入 / 输出 / 缓存写入 / 缓存读取和按模型拆分。
- **快**：读一遍文件同时算出四种统计，重度使用一个月的数据约 2.5 秒。
- **只在本地**：只读本机文件，不发任何网络请求，没有埋点。
- **零依赖**：约 250 行原生 JavaScript，五分钟能读完。
- **不挑模型**：Claude Code 记下来的模型都算，走中转 / 代理的也一样。

## 安装

到 [Releases](https://github.com/sountstars/vscode-claude-token-usage/releases) 下载最新的 `.vsix`，然后：

```bash
code --install-extension claude-token-usage-0.2.0.vsix
```

或者在 VS Code 扩展面板 → `···` → **从 VSIX 安装…**

从源码构建：

```bash
git clone https://github.com/sountstars/vscode-claude-token-usage.git
cd vscode-claude-token-usage
./pack.sh                                    # 不需要 npm
code --install-extension claude-token-usage-*.vsix
```

## 设置

| 设置项 | 默认值 | 说明 |
|---|---|---|
| `claudeTokenUsage.mode` | `today` | `today` / `block` / `week` / `month`，点击状态栏切换也会改这里 |
| `claudeTokenUsage.alignment` | `left` | 放在状态栏左侧还是右侧，改完重载窗口生效 |
| `claudeTokenUsage.priority` | `0` | 同一侧内的位置，越大越靠左，改完重载窗口生效 |
| `claudeTokenUsage.refreshSeconds` | `60` | 刷新间隔（秒），最小 10 |

命令：**Claude Token Usage: Switch Display**（切换显示）、**Claude Token Usage: Refresh**（刷新）。

## 统计口径

- 读取 `~/.claude/projects/**/*.jsonl` 和 `~/.config/claude/projects/**/*.jsonl`；设置了 `CLAUDE_CONFIG_DIR` 时读其中列出的目录（逗号分隔）。
- 只算带 `usage` 字段的 assistant 消息，按 `message.id + requestId` 去重，规则同 ccusage。
- 合计 = 输入 + 输出 + 缓存写入 + 缓存读取。
- 日、周、月的边界按**本地时区**的零点算。
- 5 小时窗口规则同 ccusage：从首条消息所在整点开始，持续 5 小时；中间空档超过 5 小时也会开新窗口。
- 不显示费用：新模型的离线价格经常缺失，中转站价格也各不相同，显示金额反而会误导。

已用真实数据和 ccusage 对比：今日、近 7 天、本月数字完全一致。

## 常见问题

**状态栏没出现？**
执行 **Developer: Reload Window**。还没有的话，在状态栏右键，确认勾选了 *Claude Token Usage*。

**能挪位置吗？**
用 `alignment` 和 `priority`。VS Code 不支持拖动状态栏项，所有插件都只能这样调。

**显示 `--`？**
没找到会话文件。确认这台机器上跑过 Claude Code，或设置 `CLAUDE_CONFIG_DIR`。

## 开发

```bash
node usage.test.js   # 自测：去重、日/周/月边界、5 小时窗口、跳过旧文件
./pack.sh            # 打包 .vsix
```

目录结构：

```
usage.js        读取并汇总会话日志（不依赖 VS Code）
extension.js    状态栏、切换菜单、悬停明细
usage.test.js   自测
pack.sh         不依赖 vsce 的打包脚本
```

欢迎提 Issue 和 PR。

## 许可

[MIT](LICENSE)
