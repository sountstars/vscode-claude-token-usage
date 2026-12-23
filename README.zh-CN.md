<p align="center">
  <img src="media/icon.png" width="96" alt="Claude Token Usage 图标">
</p>

<h1 align="center">Claude Token Usage</h1>

<p align="center">
  把 <a href="https://claude.com/claude-code">Claude Code</a> 的用量常驻在 VS Code 状态栏。<br>
  token 或估算费用 · 5 小时窗口燃烧速度与超限提醒 · 上下文占用 · 30 天仪表盘。
</p>

<p align="center">
  <a href="https://github.com/sountstars/vscode-claude-token-usage/releases"><img alt="Release" src="https://img.shields.io/github/v/release/sountstars/vscode-claude-token-usage?color=C2593A"></a>
  <img alt="VS Code" src="https://img.shields.io/badge/VS%20Code-%E2%89%A5%201.80-007ACC">
  <img alt="依赖" src="https://img.shields.io/badge/dependencies-0-success">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b> · <a href="docs/introducing.zh-CN.md">📝 介绍文章</a>
</p>

<p align="center">
  <img src="media/preview.svg" alt="预览：状态栏、切换菜单与悬停明细" width="880">
</p>

## 为什么做这个

[`ccusage`](https://github.com/ryoppippi/ccusage) 和 [Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor) 都很好用，但都在终端里，要专门打开、等它扫完。
这个插件把同样的数字放到你本来就在看的位置。首次加载之后只读会话日志新追加的部分，刷新只要几十毫秒。

## 功能

### 状态栏：点一下切换

| 类型 | 示例 | 看什么 |
|---|---|---|
| 今日 | `今日 348.0M` / `今日 $219` | 今天 0 点以来的 token 或估算费用 |
| 5 小时窗口 | `5h 351.9M 88% · 剩0h38m` | 当前计费窗口、占上限的比例、距重置还有多久 |
| 会话 | `会话 42% · 554.2M` | 最近活跃会话的上下文占用和本会话用量 |
| 近 7 天 | `7天 1.29B` | 滚动一周 |
| 本月 | `本月 2.24B` | 本月 1 日以来 |

- **token / 费用切换**：在同一个菜单里切。费用按 Anthropic 官方 API 单价估算（见下文）。
- **燃烧速度和预测**：悬停可看当前窗口每分钟用多少、按这个速度窗口结束时会用到多少。
- **超限提醒**：用到窗口上限 80%（或预计会超）时状态栏变黄，超过 100% 变红，每个窗口每档只弹一次提醒；会话上下文超过 90% 时提醒你 `/compact`。
- **悬停看全部**：今日 / 近 7 天 / 本月 / 当前窗口的 token 和费用、窗口与会话信息、按模型拆分。

### 仪表盘

执行 **Claude Token Usage: Open Dashboard**（或从状态栏菜单里选「打开仪表盘」）：

<p align="center">
  <img src="media/dashboard.png" alt="仪表盘：30 天柱状图、按模型和项目统计、最近会话（演示数据）" width="800">
</p>

- 近 30 天每日柱状图，可在 token / 费用之间切换，悬停看当天明细
- 统计卡片：今日、近 7 天、近 30 天、日均、缓存命中率、输出占比
- 按模型、按项目（工作目录）统计，以及最近会话列表
- 导出每日数据 CSV，或全部数据 JSON
- 跟随 VS Code 明暗主题

*（截图使用演示数据。）*

### 另外

- **只在本地**：只读本机文件，不联网、不埋点、不碰登录凭证。
- **零依赖**：原生 JavaScript，一口气能读完。
- **不挑模型**：Claude Code 记下来的模型都算，走中转的也一样，单价可以自己补。

## 安装

到 [Releases](https://github.com/sountstars/vscode-claude-token-usage/releases) 下载最新的 `.vsix`，然后：

```bash
code --install-extension claude-token-usage-0.3.2.vsix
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
| `claudeTokenUsage.mode` | `today` | `today` / `block` / `week` / `month` / `session`，点击状态栏切换也会改这里 |
| `claudeTokenUsage.unit` | `tokens` | `tokens` 或 `cost` |
| `claudeTokenUsage.blockLimit` | `"max"` | 5 小时窗口的上限。`"max"`：近 30 天已结束窗口里你自己的最高值（同 `ccusage blocks --token-limit max`）；数字：自定义上限，与状态栏同口径（含缓存）；`"off"`：不设上限 |
| `claudeTokenUsage.notifications` | `true` | 窗口超限、上下文超过 90% 时提醒（每档一次） |
| `claudeTokenUsage.prices` | `{}` | 补充或覆盖单价（美元 / 百万 token），键是模型名或前缀，见下文 |
| `claudeTokenUsage.alignment` | `left` | 放在状态栏左侧还是右侧，改完重载窗口生效 |
| `claudeTokenUsage.priority` | `0` | 同一侧内的位置，越大越靠左，改完重载窗口生效 |
| `claudeTokenUsage.refreshSeconds` | `60` | 刷新间隔（秒），最小 10 |

命令：**Open Dashboard**（打开仪表盘）、**Switch Display**（切换显示）、**Refresh**（刷新）。

### 单价

内置的是 Anthropic 官方 API 价目（美元 / 百万 token，2026 年 10 月）：

| 模型 | 输入 | 输出 | 缓存读取 |
|---|---:|---:|---:|
| `claude-fable-5-1` | 10 | 50 | 0.25 |
| `claude-opus-5-5` | 4 | 20 | 0.20 |
| `claude-opus-5`、`claude-opus-4-8/4-7/4-6` | 5 | 25 | 0.50 |
| `claude-sonnet-5-5`、`claude-sonnet-5` | 2 | 10 | 0.20 |
| `claude-sonnet-4-6` | 3 | 15 | 0.30 |
| `claude-haiku-5-5`（提示 ≤100K / 以上） | 0.10 / 0.50 | 0.50 / 2.50 | 0.01 / 0.05 |
| `claude-haiku-4-5` | 1 | 5 | 0.10 |

缓存写入：5 分钟缓存按输入价 1.25 倍，1 小时缓存按 2 倍（Claude Code 日志里记录了用的是哪种）。fast 模式按 2 倍计。
没有单价的模型显示 **无单价**，不计入费用；金额里有部分 token 没算进去时标 `*`。

走中转站、Bedrock 或 Vertex 的，按实际价格覆盖：

```json
"claudeTokenUsage.prices": {
  "my-relay-model": { "input": 2, "output": 8, "cacheRead": 0.2 },
  "claude-opus-5-5": { "input": 3, "output": 15 }
}
```

`cacheWrite` 可不填（默认输入价的 1.25 / 2 倍）；`cacheRead` 默认输入价的 0.1 倍。

> 费用是**按 API 单价的估算**，不是账单。Pro / Max 订阅不按这个收费。

## 统计口径

- 读取 `~/.claude/projects/**/*.jsonl` 和 `~/.config/claude/projects/**/*.jsonl`；设置了 `CLAUDE_CONFIG_DIR` 时读其中列出的目录（逗号分隔）。
- 只算带 `usage` 的 assistant 消息，按 `message.id + requestId` 去重。`requestId` 为空时（经网关 / 中转的请求常常没有）改按 `message.id` 去重：Claude Code 会把一条回复拆成几行写入、每行带同一份用量，逐行累加会多算一两倍。
- 合计 = 输入 + 输出 + 缓存写入 + 缓存读取；日、周、月边界按本地时区。
- 5 小时窗口规则同 ccusage：从首条消息所在整点开始，持续 5 小时；空档超过 5 小时开新窗口。燃烧速度 = 窗口用量 ÷ 首末两条消息之间的分钟数。
- 上下文占用 = 会话最后一条消息的输入 + 缓存 token，除以该模型的上下文窗口（当前 Claude 模型为 1M）。

有 `requestId` 时与 ccusage 完全一致；没有时 ccusage 会逐行累加而多算——实测某天 ccusage 显示 951M，去重后实际是 422M，本插件显示的是后者。

## 常见问题

**状态栏没出现？**
执行 **Developer: Reload Window**。还没有的话，在状态栏右键，确认勾选了 *Claude Token Usage*。

**能挪位置吗？**
用 `alignment` 和 `priority`。VS Code 不支持拖动状态栏项，所有插件都只能这样调。

**为什么 5 小时上限是我自己的纪录，不是官方额度？**
Pro / Max 的官方额度没有按 token 公布，要读到它得用你的登录凭证去调接口。`"max"` 拿你自己最忙的窗口做比较，ccusage 也是这么做的。知道自己额度的话直接填数字。

**显示 `--`？**
没找到会话文件。确认这台机器上跑过 Claude Code，或设置 `CLAUDE_CONFIG_DIR`。

## 开发

```bash
node usage.test.js   # 自测：单价、去重、增量读取、窗口、燃烧速度、上限、会话、仪表盘
./pack.sh            # 打包 .vsix
```

```
usage.js        读取并汇总会话日志（不依赖 VS Code）
pricing.js      单价表、费用与上下文窗口
extension.js    状态栏、切换菜单、悬停明细、提醒
dashboard.js    仪表盘面板与导出
usage.test.js   自测
pack.sh         不依赖 vsce 的打包脚本
```

欢迎提 Issue 和 PR。

## 赞助

如果它帮你省了几次切终端的功夫，欢迎请作者喝杯咖啡；顺手点个 Star 也是很大的鼓励。⭐

<p align="center">
  <img src="media/donate-alipay.png" width="240" alt="支付宝收款码">
</p>

## 许可

[MIT](LICENSE)
