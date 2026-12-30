# Weekly sector refresh

The Research Hub sector dashboards are static files. A Monday refresh rewrites research content; it does not change routes, nav numbering, or page shells.

This note records what the previous weekly Claude task actually changed, so a later automation can take the same job over. It is documentation only.

## What the live pages read

Sector dashboards (`/private/ai.html`, `/private/power.html`, and the other sector pages) render from:

- `private/sectors-data.js` — `window.FYN_SECTORS[<id>]`

The weekly brief page (`/private/overview.html`) renders from:

- `window.FYN_BRIEF` in the same `private/sectors-data.js`

A parallel JSON mirror lives under `private/data/`. The public homepage (`index.html` via `assets/js/landing.js`) reads `private/data/overview.json` and `private/data/<sector>.json` for momentum, heat, and ticker counts. The November 2026 Monday commits updated those JSON files; the live sector HTML pages themselves load `sectors-data.js`.

Keep both in sync. If only the JSON moves, the dashboard stays stale. If only `sectors-data.js` moves, the homepage counts and the archive snapshot drift.

## Files a Monday sector refresh updates

### 1. One JSON feed per sector

`private/data/<sector>.json`

Current ids:

`ai`, `robotics`, `defense`, `nuclear`, `minerals`, `space`, `storage`, `biotech`, `quantum`, `power`, `cyber`, `datacenters`, `digital`, `mobility`

The biotech id and URL stay `biotech` / `/private/biotech.html`. The display name is `AI Biotech & Multiomics`.

Fields that change week to week:

| Field | What changes |
| --- | --- |
| `generated` | The Monday date, e.g. `Dec 30, 2026`. |
| `kicker` | Month stamp when the month rolls, e.g. `… // DEC 2026`. |
| `kpis[]` | `value`, `sub`, `label` — the four headline figures and their notes. |
| `themes[]` | The week's sector themes: `tag`, `title`, `description`. |
| `tiers[].rows[]` | `angle` and `watch for` for each ticker. Add or remove a row only when the watchlist itself changes. |
| `private_watchlist[]` | `value` and `note` for each private name. |
| `bear_case[]` | `title` and `description`. |
| `catalysts[]` | Drop events that have passed; add the week's news and the next dated events. |
| `etfs[]` | Price or return notes when a fresh figure is verified. |
| `sources[]` | Sources actually used that week. |
| `footnote` | As-of caveats, stale prices, and anything that could not be verified. |
| `stance.as_of` | Same Monday date. |
| `stance.positions[]` | `stance`, `weight`, `note`, and `change` (`up`, `down`, `new`, or `null`). |

Fields that stay stable unless the sector is redesigned: `sector`, `title`, `heading`, `subheading`, `disclaimer`, tier labels, column headers, and the stance `basis` text.

### 2. The live dashboard object

`private/sectors-data.js` — the matching `window.FYN_SECTORS.<id>` object.

Fields that change week to week:

| Field | Shape | What changes |
| --- | --- | --- |
| `momentum` | string | One of the hub tags: `Constructive`, `Mixed`, `Bifurcated`, `Crosscurrents`, `Extreme spec`, `Most active`. |
| `heat` | number | Valuation heat, 0–10. |
| `asOf` | `YYYY-MM-DD` | Monday of the refresh. The page header reads this. |
| `stats` | `[label, value, note]` | Four headline stats. |
| `watch` | `[tier, ticker, company, stance, what happened, what to watch]` | Stance and both prose columns. |
| `privates` | `[name, mark, round, note]` | Private-market notes. |
| `bear` | `[title, argument, counter]` | Bear case. |
| `catalysts` | `[date, title, detail]` | Recent news and upcoming events. |
| `etfs` | `[ticker, name, note, returnOrNull]` | ETF notes and the numeric return used for the bar. |
| `etfLabel` | string | The return window shown above the ETF bars. |
| `srcCount`, `sources` | number, string[] | Sources used that edition. |

Usually left alone: `n`, `kicker`, `title`, `sub`, and `tiers` (`[tier number, label, sleeve percent]`). Change those only when the sector definition changes.

### 3. Weekly brief, after the sector pages

These are a separate Monday job, usually committed after the sector refreshes:

| File | What changes |
| --- | --- |
| `private/sectors-data.js` → `window.FYN_BRIEF` | `strip`, `sect`, `heat`, `themes`, `news`, `ahead`. `sect` is one row per sector: id, name, momentum, raised[], cut[], story, fundamentals check. |
| `private/data/overview.json` | Mirror of the weekly brief: `week_of`, `sector_scoreboard`, `cross_cutting_themes`, `news_of_the_week`, `week_ahead`, `risk_gauge`, `stance_changes`. |
| `private/markets.html` | Catalyst calendar, IPO pipeline, and private watch embedded in the page. |
| `private/macro.html` | Macro dashboard figures. |
| `private/overview.html` | Occasional header date line. The body is rendered from `FYN_BRIEF`. |

### 4. Archive snapshot, last

After the sector JSON is updated, copy each refreshed feed to:

`private/archive/YYYY-MM-DD/<sector>.json`

Then append that date to `private/archive/index.json` (`weeks[].date` and `weeks[].sectors`). Snapshots are append-only.

The November 2026 pattern was one commit per sector (`Weekly <sector> dashboard refresh`), then a weekly-brief commit, then an archive commit. Sector dates were not always the same Monday: some sleeves landed on Sunday and the brief on Monday.

## What a weekly refresh does not rewrite

- Sector HTML shells (`private/<id>.html`) — they only set `SECTOR_ID` and load the data.
- `private/sector.js` nav, unless a sector is added, removed, or renamed.
- Daily Brief JSON. That is a separate weekday job documented in `private/data/daily-brief/README.md`.
- Historical archive files.

## Rules the previous refreshes followed

- Use figures that can be sourced. If a price or print cannot be verified, say so or leave it out.
- Note overlap when a ticker sits in more than one sleeve (for example GE Vernova, Constellation, Tesla, Waymo, Nvidia).
- Stance labels on the dashboard are `Core`, `Hold`, `Watch`, `Spec`, `Trim`, `Avoid`. The JSON stance block uses `core`, `watch`, `spec`, `avoid`.
- Do not invent a return for an ETF when the figure was not checked; use `null`.

## Sector ids and pages

| n | id | Page | Display name |
| --- | --- | --- | --- |
| 01 | `ai` | `/private/ai.html` | AI & Compute |
| 02 | `robotics` | `/private/robotics.html` | Robotics |
| 03 | `defense` | `/private/defense.html` | Defense Tech |
| 04 | `nuclear` | `/private/nuclear.html` | Nuclear & SMRs |
| 05 | `minerals` | `/private/minerals.html` | Critical Minerals |
| 06 | `space` | `/private/space.html` | Space Economy |
| 07 | `storage` | `/private/storage.html` | Energy Storage |
| 08 | `biotech` | `/private/biotech.html` | AI Biotech & Multiomics |
| 09 | `quantum` | `/private/quantum.html` | Quantum |
| 10 | `power` | `/private/power.html` | Power & Grid Infrastructure |
| 11 | `cyber` | `/private/cyber.html` | Cybersecurity & AI Security |
| 12 | `datacenters` | `/private/datacenters.html` | Data Centres & Networking |
| 13 | `digital` | `/private/digital.html` | Digital Assets & Tokenisation |
| 14 | `mobility` | `/private/mobility.html` | Autonomous Mobility |
