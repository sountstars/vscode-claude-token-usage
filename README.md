<p align="center">
  <img src="media/icon.png" width="96" alt="Claude Token Usage icon">
</p>

<h1 align="center">Claude Token Usage</h1>

<p align="center">
  Your <a href="https://claude.com/claude-code">Claude Code</a> usage, always visible in the VS Code status bar.<br>
  Tokens or estimated cost · 5-hour block burn rate and limit warnings · context usage · a 30-day dashboard.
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

[`ccusage`](https://github.com/ryoppippi/ccusage) and [Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor) are great, but they live in a terminal you have to open and wait for.
This extension puts the same numbers where you already look. After the first load it only reads the bytes appended to your session logs, so a refresh takes tens of milliseconds.

## Features

### Status bar — click to switch

| View | Example | What it tells you |
|---|---|---|
| Today | `今日 348.0M` / `今日 $219` | Tokens or estimated cost since midnight |
| 5-hour block | `5h 351.9M 88% · 剩0h38m` | Current billing window, share of your limit, time until reset |
| Session | `会话 42% · 554.2M` | Context window used by your most recent session, plus its total |
| Last 7 days | `7天 1.29B` | Rolling week |
| This month | `本月 2.24B` | Since the 1st |

- **Tokens or cost** — toggle from the same menu. Cost uses official Anthropic API prices (see below).
- **Burn rate and projection** — hover shows tokens per minute in the current block and where you'll end up at this pace.
- **Limit warnings** — the item turns yellow at 80 % of the block limit (or when the projection exceeds it) and red above 100 %; a one-time notification fires per block. Context above 90 % suggests `/compact`.
- **Hover for everything** — today / 7 days / month / block totals with cost, the block and session lines, and a per-model breakdown.

### Dashboard

Run **Claude Token Usage: Open Dashboard** (or pick it from the status bar menu):

<p align="center">
  <img src="media/dashboard.png" alt="Dashboard with 30-day chart, per-model and per-project tables, recent sessions (demo data)" width="800">
</p>

- 30-day daily chart, switchable between tokens and cost, with per-day hover details
- Summary cards: today, 7 days, 30 days, daily average, cache hit rate, output share
- Breakdown by model and by project (working directory), plus recent sessions
- Export daily data as CSV or everything as JSON
- Follows your VS Code theme

*(Screenshot uses demo data.)*

### Also

- **Private** — reads local files only. No network requests, no telemetry, no credentials.
- **Zero dependencies** — plain JavaScript you can read in one sitting.
- **Any model Claude Code logs**, including models behind relays; add their prices yourself.

## Install

Download the latest `.vsix` from [Releases](https://github.com/sountstars/vscode-claude-token-usage/releases), then:

```bash
code --install-extension claude-token-usage-0.3.2.vsix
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
| `claudeTokenUsage.mode` | `today` | `today` / `block` / `week` / `month` / `session`. Clicking the status bar changes this too. |
| `claudeTokenUsage.unit` | `tokens` | `tokens` or `cost`. |
| `claudeTokenUsage.blockLimit` | `"max"` | Limit for the 5-hour block. `"max"`: your highest completed block in the last 30 days (like `ccusage blocks --token-limit max`). A number: your own limit, same token basis as the status bar (includes cache). `"off"`: no limit. |
| `claudeTokenUsage.notifications` | `true` | One-time warnings for the block limit and for context above 90 %. |
| `claudeTokenUsage.prices` | `{}` | Add or override prices in USD per million tokens, keyed by model name or prefix. See below. |
| `claudeTokenUsage.alignment` | `left` | Which side of the status bar. Reload the window to apply. |
| `claudeTokenUsage.priority` | `0` | Position within that side; higher is further left. Reload the window to apply. |
| `claudeTokenUsage.refreshSeconds` | `60` | Refresh interval in seconds (minimum 10). |

Commands: **Open Dashboard**, **Switch Display**, **Refresh**.

### Prices

Built-in prices are Anthropic's first-party API list prices (USD per million tokens, October 2026):

| Model | Input | Output | Cache read |
|---|---:|---:|---:|
| `claude-fable-5-1` | 10 | 50 | 0.25 |
| `claude-opus-5-5` | 4 | 20 | 0.20 |
| `claude-opus-5`, `claude-opus-4-8/4-7/4-6` | 5 | 25 | 0.50 |
| `claude-sonnet-5-5`, `claude-sonnet-5` | 2 | 10 | 0.20 |
| `claude-sonnet-4-6` | 3 | 15 | 0.30 |
| `claude-haiku-5-5` (≤ 100K prompt / above) | 0.10 / 0.50 | 0.50 / 2.50 | 0.01 / 0.05 |
| `claude-haiku-4-5` | 1 | 5 | 0.10 |

Cache writes are 1.25× input for the 5-minute TTL and 2× for the 1-hour TTL (Claude Code's logs record which one). Fast mode counts at 2×.
Models without a price are shown as **无单价** (no price) and excluded from cost; amounts that leave some tokens out are marked `*`.

Using a relay, Bedrock or Vertex? Override with your actual prices:

```json
"claudeTokenUsage.prices": {
  "my-relay-model": { "input": 2, "output": 8, "cacheRead": 0.2 },
  "claude-opus-5-5": { "input": 3, "output": 15 }
}
```

`cacheWrite` is optional (defaults to 1.25× / 2× input); `cacheRead` defaults to 0.1× input.

> Cost is an **estimate at API prices**, not a bill. Pro / Max subscriptions are not charged this way.

## How it counts

- Reads `~/.claude/projects/**/*.jsonl` and `~/.config/claude/projects/**/*.jsonl`, or every path listed in `CLAUDE_CONFIG_DIR` (comma separated).
- Counts assistant messages that carry a `usage` field, deduplicated by `message.id + requestId`. When `requestId` is empty (requests through a gateway or relay often lack it), it falls back to `message.id` alone: Claude Code writes one reply as several lines that all carry the same usage, so counting every line would double- or triple-count.
- Total = input + output + cache creation + cache read. Day, week and month boundaries use your local time zone.
- 5-hour blocks follow ccusage: a block starts at the top of the hour of its first message and lasts 5 hours; a gap of more than 5 hours starts a new one. Burn rate = block tokens ÷ minutes between its first and last message.
- Context usage = input + cache tokens of the session's last message, against the model's context window (1M for current Claude models).

When `requestId` is present, totals match ccusage exactly. When it is missing, ccusage adds up every line and over-reports — on one real day, ccusage said 951M while the deduplicated total was 422M; this extension reports the latter.

## FAQ

**The status bar item does not show up.**
Run **Developer: Reload Window**. If it still is not there, right-click the status bar and make sure *Claude Token Usage* is checked.

**Can I move it?**
Use `alignment` and `priority`. VS Code does not support dragging status bar items, so this is the only way — for any extension.

**Why is the 5-hour limit my own record and not the official one?**
Official Pro / Max limits are not published as token counts, and reading them would require your login credentials. `"max"` compares you with your own busiest block, which is what ccusage does too. Set a number if you know your limit.

**It shows `--`.**
No session files were found. Check that Claude Code has run on this machine, or set `CLAUDE_CONFIG_DIR`.

## Development

```bash
node usage.test.js   # self-test: pricing, dedup, incremental reads, blocks, burn rate, limits, session, dashboard
./pack.sh            # build the .vsix
```

```
usage.js        read and aggregate session logs (no VS Code dependency)
pricing.js      price table, cost and context window
extension.js    status bar, mode picker, tooltip, warnings
dashboard.js    dashboard webview and export
usage.test.js   self-test
pack.sh         builds the .vsix without vsce
```

Issues and pull requests are welcome.

## Support / 赞助

If this saves you a trip to the terminal, you can buy me a coffee. Starring the repo helps too. ⭐

<p align="center">
  <img src="media/donate-alipay.png" width="240" alt="Alipay QR code for donations">
</p>

## License

[MIT](LICENSE)
