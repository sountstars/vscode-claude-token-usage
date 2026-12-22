# Claude Token Usage

Show [Claude Code](https://claude.com/claude-code) token usage in the VS Code status bar: today, the current 5-hour block, last 7 days, or this month.
Numbers match `ccusage`, but it skips session files not modified in the period, so a refresh takes 1–3 seconds instead of tens of seconds.

在 VS Code 状态栏显示 Claude Code 的 token 用量（今日 / 5 小时窗口 / 近 7 天 / 本月），口径与 `ccusage` 一致；跳过统计区间内没改动过的会话文件，刷新 1–3 秒。

```
今日 348.0M        5h 351.9M · 剩0h38m        7天 1.29B        本月 2.24B
```

Click the item to switch what it shows / 点击状态栏切换显示类型:

| Mode | Shows | Same as |
|---|---|---|
| 今日 Today | 00:00 to now | `ccusage daily` |
| 5h Block | Current 5-hour billing window and time until it resets | `ccusage blocks --active` |
| 7天 Week | Last 7 days including today | `ccusage daily --since` |
| 本月 Month | 1st of this month to now | `ccusage daily --since` |

Hover to see all four at once, plus input / output / cache breakdown per model for the selected mode.

## Install

Download the `.vsix` from [Releases](https://github.com/sountstars/vscode-claude-token-usage/releases), then:

```bash
code --install-extension claude-token-usage-0.2.0.vsix
```

Or build it yourself:

```bash
./pack.sh                      # no dependencies, outputs claude-token-usage-<version>.vsix
code --install-extension claude-token-usage-*.vsix
```

## Settings

| Setting | Default | Description |
|---|---|---|
| `claudeTokenUsage.mode` | `today` | `today` / `block` / `week` / `month` (or click the status bar item) |
| `claudeTokenUsage.alignment` | `left` | `left` or `right` side of the status bar (reload window to apply) |
| `claudeTokenUsage.priority` | `0` | Order within that side; higher is further left (reload window to apply) |
| `claudeTokenUsage.refreshSeconds` | `60` | Refresh interval, minimum 10 |

## How it counts

- Reads `~/.claude/projects/**/*.jsonl` and `~/.config/claude/projects/**/*.jsonl` (or every path in `CLAUDE_CONFIG_DIR`, comma separated).
- Counts assistant messages by **local** time; day, week and month boundaries are local midnight.
- 5-hour blocks follow ccusage: a block starts at the hour of its first message and ends 5 hours later; a gap longer than 5 hours also starts a new block.
- Deduplicates by `message.id + requestId`, the same as ccusage.
- Total = input + output + cache creation + cache read.
- No cost is shown: pricing for new models is often unavailable offline, so a dollar figure would be misleading.

Everything stays local. The extension makes no network requests.

## Development

```bash
node usage.test.js   # self-test
```

## License

MIT
