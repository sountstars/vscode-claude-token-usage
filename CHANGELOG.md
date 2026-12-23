# Changelog

## 0.3.3 — 2026-12-23

- **Fix over-counting when `requestId` is missing.** Requests through a gateway or relay often have no `requestId`, and Claude Code writes one reply as several lines with the same usage. Those lines are now deduplicated by `message.id`. On real data this brought one day from 951M (what ccusage also reports) down to the correct 422M, matching the team usage dashboard.

## 0.3.2 — 2026-12-22

- No more `…` placeholder: the status bar item appears once the first numbers are ready (or `--` with the reason on hover).
- If another copy is already running in the same window, this one quietly steps aside instead of failing and leaving a stuck item.
- Tooltip shows when the numbers were last updated, the refresh interval, and a one-click refresh — useful with long intervals such as one hour.

## 0.3.1 — 2026-12-22

- Show the status bar item only after commands are registered, so a failed activation no longer leaves a stuck `…` item.

## 0.3.0 — 2026-12-22

- **Estimated cost.** Built-in Anthropic API prices (Claude 5 family and 4.x), 5-minute vs 1-hour cache writes, Haiku 5.5 tiers, fast mode. Toggle the status bar between tokens and cost. Override or add prices with `claudeTokenUsage.prices`.
- **Burn rate and limit warnings** for the 5-hour block: tokens per minute, projected total, share of the limit (`"max"` = your highest completed block, a number, or `"off"`). Yellow / red status bar and one-time notifications.
- **Session view**: context window usage of the most recent session; warns above 90 %.
- **Dashboard**: 30-day chart (tokens or cost), summary cards, cache hit rate, by model, by project, recent sessions, CSV / JSON export.
- **Incremental reads**: only bytes appended since the last refresh are parsed — refreshes drop from seconds to tens of milliseconds.

## 0.2.0 — 2026-12-22

- Click the status bar item to switch between **Today**, **5-hour block**, **Last 7 days** and **This month**. The choice is remembered.
- 5-hour block shows the time left until it resets, following `ccusage blocks` rules.
- Tooltip shows all four totals plus a per-model breakdown for the selected view.
- All four views are computed in a single pass over the session files.

## 0.1.0 — 2026-12-22

- Status bar item with today's Claude Code token usage, matching `ccusage daily`.
- Hover for input / output / cache breakdown per model.
- Settings for alignment, priority and refresh interval.
