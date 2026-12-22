<p align="center">
  <img src="media/icon.png" width="96" alt="Claude Token Usage icon">
</p>

<h1 align="center">Claude Token Usage</h1>

<p align="center">
  Your <a href="https://claude.com/claude-code">Claude Code</a> token usage, always visible in the VS Code status bar.<br>
  Today · current 5-hour block · last 7 days · this month — one click to switch.
</p>

<p align="center">
  <a href="https://github.com/sountstars/vscode-claude-token-usage/releases"><img alt="Release" src="https://img.shields.io/github/v/release/sountstars/vscode-claude-token-usage?color=C2593A"></a>
  <img alt="VS Code" src="https://img.shields.io/badge/VS%20Code-%E2%89%A5%201.80-007ACC">
  <img alt="Dependencies" src="https://img.shields.io/badge/dependencies-0-success">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="media/preview.svg" alt="Preview: status bar item, mode picker and hover details" width="880">
</p>

## Why

[`ccusage`](https://github.com/ryoppippi/ccusage) is great, but you have to leave the editor and wait while it scans every session file.
This extension puts the same numbers where you already look, and refreshes in 1–3 seconds by skipping session files that were not modified in the period.

## Features

- **Four views, one click.** Click the status bar item to switch between:

  | View | Status bar | Same numbers as |
  |---|---|---|
  | Today | `今日 348.0M` | `ccusage daily` |
  | 5-hour block | `5h 351.9M · 剩0h38m` (time until reset) | `ccusage blocks --active` |
  | Last 7 days | `7天 1.29B` | `ccusage daily --since <7 days ago>` |
  | This month | `本月 2.24B` | `ccusage daily --since <1st>` |

- **Hover for details.** All four totals at once, plus input / output / cache write / cache read and a per-model breakdown for the selected view.
- **Fast.** One pass over the files computes all four views; a month of heavy use reads in ~2.5 s.
- **Private.** Reads local files only. No network requests, no telemetry.
- **Zero dependencies.** ~250 lines of plain JavaScript you can read in five minutes.
- **Works with any model Claude Code logs**, including models behind relays or proxies.

## Install

Download the latest `.vsix` from [Releases](https://github.com/sountstars/vscode-claude-token-usage/releases), then:

```bash
code --install-extension claude-token-usage-0.2.0.vsix
```

Or in VS Code: Extensions view → `···` → **Install from VSIX…**

Build from source:

```bash
git clone https://github.com/sountstars/vscode-claude-token-usage.git
cd vscode-claude-token-usage
./pack.sh                                    # no npm needed
code --install-extension claude-token-usage-*.vsix
```

## Settings

| Setting | Default | Description |
|---|---|---|
| `claudeTokenUsage.mode` | `today` | `today` / `block` / `week` / `month`. Clicking the status bar item changes this too. |
| `claudeTokenUsage.alignment` | `left` | Which side of the status bar. Reload the window to apply. |
| `claudeTokenUsage.priority` | `0` | Position within that side; higher is further left. Reload the window to apply. |
| `claudeTokenUsage.refreshSeconds` | `60` | Refresh interval in seconds (minimum 10). |

Commands: **Claude Token Usage: Switch Display**, **Claude Token Usage: Refresh**.

## How it counts

- Reads `~/.claude/projects/**/*.jsonl` and `~/.config/claude/projects/**/*.jsonl`, or every path listed in `CLAUDE_CONFIG_DIR` (comma separated).
- Counts assistant messages that carry a `usage` field, deduplicated by `message.id + requestId` — the same rule as ccusage.
- Total = input + output + cache creation + cache read.
- Day, week and month boundaries use your **local** time zone.
- 5-hour blocks follow ccusage: a block starts at the top of the hour of its first message and lasts 5 hours; a gap of more than 5 hours also starts a new block.
- Cost is not shown. Offline pricing is often missing for new models, and relay prices differ, so a dollar figure would be misleading.

Verified against ccusage on real data: identical totals for today, 7 days and month.

## FAQ

**The status bar item does not show up.**
Run **Developer: Reload Window**. If it still is not there, right-click the status bar and make sure *Claude Token Usage* is checked.

**Can I move it?**
Use `alignment` and `priority`. VS Code does not support dragging status bar items, so this is the only way — for any extension.

**It shows `--`.**
No session files were found. Check that Claude Code has run on this machine, or set `CLAUDE_CONFIG_DIR`.

## Development

```bash
node usage.test.js   # self-test: dedup, day/week/month boundaries, 5-hour blocks, file skipping
./pack.sh            # build the .vsix
```

Project layout:

```
usage.js        reading and aggregating session logs (no VS Code dependency)
extension.js    status bar item, mode picker, tooltip
usage.test.js   self-test
pack.sh         builds the .vsix without vsce
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE)
