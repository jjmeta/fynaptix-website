# Paper-trading bots dashboard

The live page is [`/bots/`](https://fynaptix.com/bots/). It shows Jeremy’s paper books only. No real money is traded from this page.

## Access gate

Vercel Routing Middleware in [`middleware.js`](../middleware.js) password-protects `/bots` and every path under it, including `/bots/setup/`, `/bots/archive/`, and `/bots/?bot=` detail views. The password is never stored in the repo.

Set these Vercel environment variables for Production, and for Preview if preview deployments should use the same gate:

- `BOTS_PASSWORD` — the shared password entered on the login form
- `BOTS_AUTH_SECRET` — a long random string used to sign the login cookie

If either variable is missing, `/bots/` returns 503 and stays closed. A successful login sets an HttpOnly cookie for 14 days. Open [`/bots/logout`](https://fynaptix.com/bots/logout) to clear it.

`/private/` has no server-side gate. Those pages are public HTML with `noindex` only. This bots gate does not run on `/private/` or any other route.

The overview lists every book in Active, Experimental, and Retired groups. Open a book at `/bots/?bot=<id>` (for example `/bots/?bot=xsmom_p`) for the full curve, stats, positions, and trades. The back button returns to the overview.

## Data source

The paper books run on a separate Linux box with no inbound access. That box publishes one JSON file:

| | |
|---|---|
| Branch | `bot-data` |
| Path | `bots/paper-snapshot.json` |
| Raw URL | `https://raw.githubusercontent.com/jjmeta/fynaptix-website/bot-data/bots/paper-snapshot.json` |

The page fetches that URL in the browser, adds a cache-busting `t=` query param, and refreshes every 5 minutes. If the snapshot `updated_utc` is older than 45 minutes, the page marks the data stale.

If the fetch fails (including when the `bot-data` branch does not exist yet), the page loads the bundled fallback [`bots/data/paper-snapshot.sample.json`](data/paper-snapshot.sample.json) and labels it **sample data**.

Pushes to `bot-data` must not deploy the website. Root [`vercel.json`](../vercel.json) sets `git.deploymentEnabled["bot-data"] = false`.

## Hidden legacy bots

Gecko Perps, Gecko Spot, Gecko Spot Fast, and FinoraBot were turned off because CoinGecko API costs were too high. Their configs stay in [`legacy-bots.json`](legacy-bots.json) with `"visible": false` and `"archived": true`. The original dashboard HTML is retained at [`archive/gecko-scout-dashboard.html`](archive/gecko-scout-dashboard.html). The live `/bots/` page does not render those bots and does not call CoinGecko or other paid APIs.

To re-enable a legacy bot later, set `"visible": true` in `legacy-bots.json` and restore the archived dashboard (or wire that bot into a future page). Do not turn CoinGecko polling back on unless you intend to pay for it.

## Snapshot schema

All money fields are USD numbers. Percents are numbers (`31.39` means +31.39%), not strings. Timestamps should be ISO-8601 UTC (`2026-12-31T00:38:00Z`). The page also accepts missing fields and the older box format (`updated_aest`, nested `xsmom_p` / `bithumb` objects, curve points `{t,e}` or `{t,s,c}`).

```json
{
  "updated_utc": "2026-12-31T00:38:00Z",
  "paper_only": true,
  "books": [
    {
      "id": "xsmom_p",
      "name": "XSMOM Book P",
      "market": "Gate.io perps",
      "status": "running",
      "started": "2026-12-01T01:11:00Z",
      "last_update": "2026-12-31T00:37:00Z",
      "start_equity": 3000.0,
      "equity": 3941.84,
      "pnl": 941.84,
      "pnl_pct": 31.39,
      "peak_equity": 4417.17,
      "drawdown_pct": -10.76,
      "open_positions": [
        {
          "symbol": "ZEC",
          "side": "long",
          "qty": 0.33,
          "price": 977.88,
          "notional": 322.82,
          "pnl": null,
          "pnl_pct": null
        }
      ],
      "closed_trades": 142,
      "wins": null,
      "win_rate_pct": null,
      "fees": 41.14,
      "funding": -51.76,
      "control": {
        "start_equity": 10000.0,
        "equity": 10000.0,
        "pnl": 0.0,
        "pnl_pct": 0.0,
        "peak_equity": 10000.0,
        "drawdown_pct": 0.0,
        "open_positions": [],
        "closed_trades": 0,
        "wins": 0,
        "win_rate_pct": null,
        "fees": 0.0,
        "funding": 0.0
      },
      "curve": [
        { "t": "2026-12-01T01:11:00Z", "equity": 2998.05 },
        { "t": "2026-12-31T00:37:00Z", "equity": 3941.84, "control": 3010.0 }
      ],
      "recent_trades": [
        {
          "t": "2026-12-31T00:01:00Z",
          "symbol": "STRK",
          "side": "buy",
          "qty": 4361.38,
          "price": 0.0733567,
          "pnl": null,
          "pnl_pct": null,
          "fee": 0.16,
          "reason": "rebalance"
        }
      ],
      "notes": "Optional free text.",
      "section": "active"
    }
  ]
}
```

### Field notes

- `status` is `running`, `stopped`, or `retired`.
- `section` is optional: `active` (default), `retired`, or `experimental`. Retired books render in a collapsed Retired section. `etf_a4` and `bramo` default to experimental when `section` is omitted.
- `control` is optional. Use it when a book has a random or benchmark sleeve (Bybit Trend Swing V1, Bithumb Early).
- `curve[].control` is optional. When present, the chart draws a second line.
- `open_positions` and `recent_trades` may be empty arrays. Extra keys are ignored.
- Overview totals on the page are computed from `section: active` books only.

### Current book ids

| id | Name | Start | Notes |
|---|---|---|---|
| `xsmom_p` | XSMOM Book P | $3,000 on 1 Dec 2026 | Gate.io perps momentum |
| `xsmom_b` | XSMOM Book B | $3,000 on 1 Dec 2026 | Momentum variant |
| `bybit_trend_v1` | Bybit Trend Swing V1 | $10,000 + $10,000 control on 30 Dec 2026 | Long-only 1x; entries only if BTC > 200-day MA |
| `bithumb_early` | Bithumb Early | $3,000 | Retired 31 Dec 2026 |
| `etf_a4` | ETF Trend Book A4 | — | Experimental, if present |
| `bramo` | Bramo Swarm | — | Experimental, if present |
