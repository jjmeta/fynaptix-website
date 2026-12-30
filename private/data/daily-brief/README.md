# Daily Brief data

The Research Hub Daily Brief at `/private/daily-brief/` is fully static. Publishing a new day means adding JSON files only. No HTML edits.

## Daily update (automation)

1. Write the day's scan to:

   `private/data/daily-brief/YYYY-MM-DD.json`

   Use the Brisbane scan date in the filename (the morning the brief is published), not the US session date.

2. Update the pointer and archive list:

   `private/data/daily-brief/index.json`

   - Set `"latest"` to the new `YYYY-MM-DD`.
   - Prepend (or append) an entry in `"briefs"` with `date`, `scanDate`, `usSession`, and `file`.

That is the full publish step. Commit and deploy those two paths.

## `index.json`

```json
{
  "latest": "2026-12-29",
  "briefs": [
    {
      "date": "2026-12-29",
      "scanDate": "Tuesday, 29 Dec 2026 (AEST)",
      "usSession": "US Session: Mon 28 Dec 2026",
      "file": "2026-12-29.json"
    }
  ]
}
```

- `latest` — date string of the brief shown at `/private/daily-brief/`.
- `briefs` — archive list. The page sorts by `date` descending. Each `file` is relative to this folder.
- Past days stay viewable at `/private/daily-brief/?date=YYYY-MM-DD`.

## Day file schema (`YYYY-MM-DD.json`)

Required fields:

| Field | Type | Notes |
| --- | --- | --- |
| `date` | string | `YYYY-MM-DD`, must match the filename. |
| `scanDate` | string | Display date, e.g. `Tuesday, 29 Dec 2026 (AEST)`. |
| `usSession` | string | US session covered, e.g. `US Session: Mon 28 Dec 2026`. |
| `summary` | string | Short paragraph for the top of the page. |
| `macro` | array | Snapshot rows. Include SPY, QQQ, VIX, SOXL, US 10Y, WTI, Bitcoin, gold. |
| `themes` | array | Key themes / headlines. |
| `sectors` | array | Sector sleeves, each with catalyst text and tickers. Historical days through 2026-12-30 cover the original nine; later scans should cover all fourteen. |
| `upcoming` | array | Upcoming catalysts. |

Optional:

| Field | Type | Notes |
| --- | --- | --- |
| `timezone` | string | Usually `AEST`. |
| `watchNote` | object | `{ "lead", "detail" }` callout above upcoming catalysts. |

### `macro[]`

```json
{ "id": "SPY", "label": "SPY", "value": "$738.58", "changePct": -0.22, "detail": "-0.22% (+0.99% 1W)", "tone": "danger" }
```

- `value` is the display string (keep `$`, `%`, and thousands separators as published).
- `changePct` is a number. Use `0` when the source says unchanged.
- `detail` is the caption under the value, including 1-week context when available.
- `tone` is optional: `success`, `danger`, `warning`, or `null`.

### `themes[]`

```json
{ "lead": "Critical Minerals", "title": "Headline", "detail": "Context.", "status": "Top sector", "tone": "success" }
```

`tone`: `success`, `warning`, `danger`, or omit.

### `sectors[]`

```json
{
  "name": "Critical Minerals",
  "tag": "Top sector",
  "catalyst": "Sleeve catalyst paragraph.",
  "tickers": [
    { "ticker": "USAR", "sector": "Critical Minerals", "price": "$6.89", "changePct": 13.13, "note": "Mover note" }
  ]
}
```

- `tag` may be `null` when the sleeve has no badge.
- Keep the sector names exactly: `AI & Compute`, `Robotics`, `Defense Tech`, `Nuclear & SMRs`, `Critical Minerals`, `Space Economy`, `Energy Storage`, `AI Biotech & Multiomics`, `Quantum`, `Power & Grid Infrastructure`, `Cybersecurity & AI Security`, `Data Centres & Networking`, `Digital Assets & Tokenisation`, `Autonomous Mobility`. Scans published before the five new sleeves were added may still list only the original nine, with the biotech sleeve named `AI Biotech`.
- Sector strength bars are computed on the page as the equal-weight average of each sector's `tickers[].changePct`. Do not store averages unless you want them for other tools.
- `price` is a display string. `changePct` is a number (not a string).

### `upcoming[]`

```json
{ "when": "Fri 1 Jan 2027", "title": "Event title", "detail": "What to watch." }
```

## Tiny example

See `example.json` in this folder. A full real day is `2026-12-29.json`.

## Do not invent numbers

Copy prices, percent changes, and notes from the daily scan source. If a figure is missing, omit the optional field rather than guessing.
