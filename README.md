# Fynaptix

## Paper-trading bots

The private dashboard at [`/bots/`](https://fynaptix.com/bots/) tracks paper books from a JSON snapshot on the `bot-data` branch. Schema, fallback sample, and the hidden legacy CoinGecko bots are documented in [`bots/README.md`](bots/README.md).

## Daily Brief (Research Hub)

The private Research Hub publishes Jeremy's weekday/Saturday market scan at [`/private/daily-brief/`](https://fynaptix.com/private/daily-brief/). The page is static and data-driven: a new day is published by writing JSON only.

**Files a daily update must add or change**

1. `private/data/daily-brief/YYYY-MM-DD.json` — the day's scan (filename uses the Brisbane scan date).
2. `private/data/daily-brief/index.json` — set `"latest"` to that date and add the day to `"briefs"`.

Schema, field notes, and a tiny example live in [`private/data/daily-brief/README.md`](private/data/daily-brief/README.md). Seeded day: `2026-12-29` (US session Mon 28 Dec 2026). Archive URLs use `/private/daily-brief/?date=YYYY-MM-DD`.

## Weekly sector refresh

The Research Hub sector dashboards refresh on Mondays. Which files change, and which fields move week to week, is documented in [`private/SECTOR-UPDATES.md`](private/SECTOR-UPDATES.md). That note is for a future automation; it is not itself a scheduled job.

# Fynaptix Claude Enterprise Edition

Updated enterprise positioning focused on:

- Claude Enterprise Systems
- MCP Integrations
- Agentic Workflows
- Claude Code
- Production AI Architecture

This version preserves the original visual identity and structure while updating the messaging and service positioning.