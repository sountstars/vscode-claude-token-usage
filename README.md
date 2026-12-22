# Claude Token Usage

Show today's [Claude Code](https://claude.com/claude-code) token usage in the VS Code status bar.
Numbers match `ccusage daily`, but it only reads session files touched today, so a refresh takes about a second instead of tens of seconds.

在 VS Code 状态栏显示 Claude Code 当天的 token 用量，口径与 `ccusage daily` 一致；只读今天改动过的会话文件，刷新约 1 秒。

```
$(pulse) 今日 325.5M
```

Hover for a breakdown (input / output / cache write / cache read, per model). Click to refresh.

## Install

Download the `.vsix` from [Releases](https://github.com/sountstars/vscode-claude-token-usage/releases), then:

```bash
code --install-extension claude-token-usage-0.1.0.vsix
```

Or build it yourself:

```bash
./pack.sh                      # no dependencies, outputs claude-token-usage-<version>.vsix
code --install-extension claude-token-usage-*.vsix
```

## Settings

| Setting | Default | Description |
|---|---|---|
| `claudeTokenUsage.alignment` | `left` | `left` or `right` side of the status bar (reload window to apply) |
| `claudeTokenUsage.priority` | `0` | Order within that side; higher is further left (reload window to apply) |
| `claudeTokenUsage.refreshSeconds` | `60` | Refresh interval, minimum 10 |

## How it counts

- Reads `~/.claude/projects/**/*.jsonl` and `~/.config/claude/projects/**/*.jsonl` (or every path in `CLAUDE_CONFIG_DIR`, comma separated).
- Counts assistant messages whose timestamp falls on today's **local** date.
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
