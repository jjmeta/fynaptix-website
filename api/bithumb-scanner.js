// Keyless Bithumb KRW wake-up + Gate.io OI tracker.
// Tracking only: public market data, no keys, no orders.
// Usage: GET /api/bithumb-scanner

const UA = 'fynaptix-research-scanner/1.0';
const STABLES = new Set(['USDT', 'USDC', 'DAI', 'TUSD', 'FDUSD', 'USDE', 'PYUSD', 'USD1', 'EURC', 'XAUT', 'PAXG', 'KRW']);
const SPIKE_RATIO = 8.0;
const SPIKE_RET = 1.5;
const SPIKE_MIN_KRW = 50_000_000;
const WATCH_RATIO = 3.0;
const BAR = 300;
const TOP_BY_VALUE = 36;
const TOP_BY_MOVE = 12;
const CONCURRENCY = 10;
const BULK_TIMEOUT_MS = 6000;
const COIN_TIMEOUT_MS = 4000;
const PAPRIKA_TTL_MS = 45 * 60 * 1000;
const SCAN_TTL_MS = 300 * 1000;
const SCAN_SWR_MS = 60 * 1000;
const FAIL_TTL_MS = 30 * 1000;
const SCAN_BUDGET_MS = 22000;
const ZERO_MEDIAN_RATIO = 999;

let scanDeadline = 0;

let paprikaCache = { at: 0, rows: null, src: 'unavailable' };
let scanCache = { at: 0, payload: null };
let failCache = { at: 0, payload: null };
let scanInflight = null;

function fnum(x) {
  const v = Number(x);
  return Number.isFinite(v) ? v : null;
}

function pct(a, b) {
  if (a == null || b == null || b === 0) return null;
  return (a / b - 1) * 100;
}

function round(v, n) {
  if (v == null || !Number.isFinite(v)) return null;
  const p = 10 ** n;
  return Math.round(v * p) / p;
}

function median(values) {
  if (!values.length) return null;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function remainingBudget() {
  if (!scanDeadline) return BULK_TIMEOUT_MS;
  return scanDeadline - Date.now();
}

async function fetchJson(url, { timeoutMs = BULK_TIMEOUT_MS, tries = 2 } = {}) {
  let lastErr = null;
  for (let i = 0; i < tries; i++) {
    const left = remainingBudget();
    if (left < 250) return { ok: false, error: 'deadline', data: null };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), Math.min(timeoutMs, left));
    try {
      const r = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': UA },
        signal: ac.signal,
      });
      if (r.status === 429 || r.status >= 500) {
        lastErr = `HTTP ${r.status}`;
        continue;
      }
      if (!r.ok) {
        lastErr = `HTTP ${r.status}`;
        return { ok: false, error: lastErr, data: null };
      }
      const data = await r.json();
      return { ok: true, error: null, data };
    } catch (e) {
      lastErr = e && e.name === 'AbortError' ? 'timeout' : (e && e.name) || 'error';
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: lastErr || 'failed', data: null };
}

function volRatio(vol, med) {
  if (med == null || !Number.isFinite(vol)) return null;
  if (med > 0) return vol / med;
  return vol >= SPIKE_MIN_KRW ? ZERO_MEDIAN_RATIO : null;
}

function scanOk(payload) {
  return Boolean(
    payload &&
      payload.meta &&
      payload.meta.bithumb_krw_coins > 0 &&
      payload.meta.gate_overlap > 0 &&
      payload.meta.complete !== false &&
      Array.isArray(payload.rows) &&
      payload.rows.length > 0
  );
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.max(1, Math.min(limit, items.length || 1));
  await Promise.all(Array.from({ length: items.length ? n : 0 }, worker));
  return out;
}

async function bithumbTickers(errors) {
  const r = await fetchJson('https://api.bithumb.com/public/ticker/ALL_KRW');
  if (!r.ok) {
    errors.push(`bithumb ALL_KRW -> ${r.error}`);
    return {};
  }
  const data = (r.data && r.data.data) || {};
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (k !== 'date' && v && typeof v === 'object') out[k] = v;
  }
  return out;
}

async function bithumbCandles(coin, errors) {
  const url = `https://api.bithumb.com/v1/candles/minutes/5?market=KRW-${encodeURIComponent(coin)}&count=200`;
  const r = await fetchJson(url, { timeoutMs: COIN_TIMEOUT_MS, tries: 1 });
  if (!r.ok) {
    errors.push(`bithumb candles ${coin} -> ${r.error}`);
    return [];
  }
  const out = [];
  for (const x of r.data || []) {
    const t = Date.parse(`${x.candle_date_time_utc}Z`) / 1000;
    if (!Number.isFinite(t)) continue;
    out.push({
      t,
      o: Number(x.opening_price),
      c: Number(x.trade_price),
      v: Number(x.candle_acc_trade_price),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function gateTickers(errors) {
  const r = await fetchJson('https://api.gateio.ws/api/v4/futures/usdt/tickers');
  if (!r.ok) {
    errors.push(`gate tickers -> ${r.error}`);
    return {};
  }
  const out = {};
  for (const x of r.data || []) {
    const c = x.contract || '';
    if (!c.endsWith('_USDT')) continue;
    const px = fnum(x.mark_price) ?? fnum(x.last);
    out[c.slice(0, -5)] = {
      price: px,
      last: fnum(x.last),
      funding: fnum(x.funding_rate),
      chg24h: fnum(x.change_percentage),
      high24h: fnum(x.high_24h),
      low24h: fnum(x.low_24h),
    };
  }
  return out;
}

async function gateOiHist(coin, errors) {
  const url = `https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=${encodeURIComponent(coin)}_USDT&interval=5m&limit=60`;
  const r = await fetchJson(url, { timeoutMs: COIN_TIMEOUT_MS, tries: 1 });
  if (!r.ok) {
    errors.push(`gate oi ${coin} -> ${r.error}`);
    return [];
  }
  return (r.data || [])
    .map((x) => [Number(x.time), fnum(x.open_interest)])
    .filter((x) => Number.isFinite(x[0]) && x[1] != null)
    .sort((a, b) => a[0] - b[0]);
}

async function marketCaps(errors) {
  const now = Date.now();
  if (paprikaCache.rows && now - paprikaCache.at < PAPRIKA_TTL_MS) {
    return { rows: paprikaCache.rows, src: 'cache' };
  }
  const r = await fetchJson('https://api.coinpaprika.com/v1/tickers', { timeoutMs: 9000, tries: 2 });
  if (!r.ok) {
    errors.push(`coinpaprika tickers -> ${r.error}`);
    if (paprikaCache.rows) return { rows: paprikaCache.rows, src: 'stale cache' };
    return { rows: [], src: 'unavailable' };
  }
  const best = {};
  for (const x of r.data || []) {
    const sym = String(x.symbol || '').toUpperCase();
    if (!sym) continue;
    const q = ((x.quotes || {}).USD) || {};
    const rank = x.rank || 1e9;
    if (!best[sym] || rank < best[sym].rank) {
      best[sym] = {
        symbol: sym,
        rank,
        market_cap: fnum(q.market_cap) || 0,
        volume_24h: fnum(q.volume_24h) || 0,
      };
    }
  }
  const rows = Object.values(best);
  paprikaCache = { at: now, rows, src: 'fresh' };
  return { rows, src: 'fresh' };
}

function oiChange4h(hist) {
  if (!hist || hist.length < 2) return null;
  const [tLast, oiLast] = hist[hist.length - 1];
  const target = tLast - 4 * 3600;
  const past = hist.filter((x) => x[0] <= target + 150);
  if (!past.length) return null;
  const prev = past[past.length - 1];
  if (tLast - prev[0] < 4 * 3600 - 600) return null;
  return pct(oiLast, prev[1]);
}

function classifyStage(row, flags) {
  const b24 = row.bith_24h_chg_pct;
  const rng = row.range_24h_pct;
  const mx = row.bith_vol_ratio_max3 || 0;
  const ret5 = row.bith_5m_ret_pct;
  const oi4 = row.oi_4h_chg_pct;
  const vm = row.vol_mcap_ratio;
  const prem = row.bith_premium_pct;
  const signs = [];
  if (mx >= 3) signs.push('vol3x');
  if (oi4 != null && oi4 >= 10) signs.push('oi4h');
  if (vm != null && vm >= 0.5) signs.push('vol/mcap');
  if (prem != null && prem >= 1.5) signs.push('prem');
  const strong = mx >= 5 && ret5 != null && ret5 > 0;
  if (b24 != null && b24 >= -2 && b24 <= 12 && rng != null && rng <= 85 && (signs.length >= 2 || strong)) {
    if (strong && signs.length < 2 && !signs.includes('vol5x')) signs.push('vol5x');
    return { stage: 'EARLY', signs };
  }
  const active = flags.includes('SPIKE') || flags.includes('WATCH') || mx >= 3 || flags.includes('OI4H+') || flags.includes('VOL>MCAP');
  if (active && ((b24 != null && b24 > 15) || (rng != null && rng >= 90))) {
    return { stage: 'EXTENDED', signs };
  }
  return { stage: null, signs };
}

function wakeupScore(row) {
  const f = row.flags || [];
  let s = 0;
  if (f.includes('EARLY')) s += 5;
  if (f.includes('SPIKE')) s += 4;
  else if (f.includes('WATCH')) s += 2;
  if (f.includes('OI4H+')) s += 1;
  if (f.includes('VOL>MCAP')) s += 1;
  return s;
}

function buildRow(coin, bith, candles, gate, oiHist, mc, usdtKrw, curBar) {
  const cs = (candles || []).filter((x) => x.t < curBar);
  const row = { coin };
  let bithPxKrw = fnum(bith.closing_price);
  if (cs.length >= 30) {
    const last = cs[cs.length - 1];
    const prior = cs.slice(-289, -1).map((x) => x.v);
    const med = median(prior);
    row.bar_utc = new Date(last.t * 1000).toISOString().slice(0, 16).replace('T', ' ');
    row.bith_vol_ratio = volRatio(last.v, med);
    row.bith_bar_krw = last.v;
    row.bith_5m_ret_pct = pct(last.c, last.o);
    let mx = null;
    for (let k = 1; k <= 3; k++) {
      if (cs.length >= 289 + k || cs.length > k + 30) {
        const seg = cs.slice(-289 - k, -k).map((x) => x.v);
        const m = median(seg);
        const r = volRatio(cs[cs.length - k].v, m);
        if (r != null) mx = mx == null ? r : Math.max(mx, r);
      }
    }
    row.bith_vol_ratio_max3 = mx;
    bithPxKrw = last.c;
  } else {
    row.bith_vol_ratio = null;
    row.bith_vol_ratio_max3 = null;
    row.bith_5m_ret_pct = null;
    row.bith_bar_krw = null;
  }

  row.bith_24h_chg_pct = fnum(bith.fluctate_rate_24H);
  row.bith_24h_krw = fnum(bith.acc_trade_value_24H);
  const g = gate || {};
  row.gate_price = g.price ?? null;
  row.gate_24h_chg_pct = g.chg24h ?? null;
  row.gate_funding_pct = g.funding != null ? g.funding * 100 : null;
  const hi = g.high24h;
  const lo = g.low24h;
  const lp = g.last;
  row.range_24h_pct =
    hi != null && lo != null && lp != null && hi > lo
      ? Math.max(0, Math.min(100, ((lp - lo) / (hi - lo)) * 100))
      : null;
  row.bith_premium_pct =
    usdtKrw && bithPxKrw && g.price ? ((bithPxKrw / usdtKrw) / g.price - 1) * 100 : null;
  row.oi_4h_chg_pct = oiChange4h(oiHist);

  if (mc && mc.market_cap) {
    row.market_cap_usd = Math.round(mc.market_cap);
    row.global_vol_24h_usd = Math.round(mc.volume_24h);
    row.vol_mcap_ratio = mc.volume_24h / mc.market_cap;
  } else {
    row.market_cap_usd = null;
    row.global_vol_24h_usd = null;
    row.vol_mcap_ratio = null;
  }

  const vr = row.bith_vol_ratio || 0;
  const vr3 = row.bith_vol_ratio_max3 || 0;
  const ret = row.bith_5m_ret_pct || 0;
  const flags = [];
  if (vr >= SPIKE_RATIO && ret >= SPIKE_RET && (row.bith_bar_krw || 0) >= SPIKE_MIN_KRW) flags.push('SPIKE');
  else if (Math.max(vr, vr3) >= WATCH_RATIO) flags.push('WATCH');
  if (row.oi_4h_chg_pct != null && row.oi_4h_chg_pct >= 10) flags.push('OI4H+');
  if (row.vol_mcap_ratio != null && row.vol_mcap_ratio >= 1) flags.push('VOL>MCAP');
  if (row.bith_premium_pct != null && row.bith_premium_pct >= 3) flags.push('PREM+');
  const { stage, signs } = classifyStage(row, flags);
  if (stage) flags.push(stage);
  row.stage = stage;
  row.early_signs = signs;
  row.flags = flags;
  row.score = wakeupScore(row);
  return row;
}

function serializeRow(r, rank) {
  return {
    coin: r.coin,
    rank,
    score: r.score,
    stage: r.stage,
    early_signs: r.early_signs || [],
    flags: r.flags || [],
    price: round(r.gate_price, 8),
    bith_24h_pct: round(r.bith_24h_chg_pct, 2),
    gate_24h_chg_pct: round(r.gate_24h_chg_pct, 2),
    bith_vol_x: round(r.bith_vol_ratio, 2),
    bith_vol_max3_x: round(r.bith_vol_ratio_max3, 2),
    bith_5m_ret_pct: round(r.bith_5m_ret_pct, 2),
    bith_24h_krw: r.bith_24h_krw != null ? Math.round(r.bith_24h_krw) : null,
    oi_4h_chg_pct: round(r.oi_4h_chg_pct, 1),
    vol_mcap: round(r.vol_mcap_ratio, 3),
    market_cap_usd: r.market_cap_usd,
    global_vol_24h_usd: r.global_vol_24h_usd,
    bith_prem_pct: round(r.bith_premium_pct, 2),
    gate_funding_pct: round(r.gate_funding_pct, 4),
    range_24h_pct: round(r.range_24h_pct, 0),
  };
}

async function runScan() {
  const t0 = Date.now();
  scanDeadline = t0 + SCAN_BUDGET_MS;
  const errors = [];
  const now = Math.floor(t0 / 1000);
  const curBar = Math.floor(now / BAR) * BAR;

  const [bcoins, gate, paprika] = await Promise.all([
    bithumbTickers(errors),
    gateTickers(errors),
    marketCaps(errors),
  ]);

  const usdtKrw = fnum((bcoins.USDT || {}).closing_price);
  const overlap = Object.keys(bcoins).filter((c) => gate[c] && !STABLES.has(c));
  const byVal = overlap.slice().sort((a, b) => (fnum(bcoins[b].acc_trade_value_24H) || 0) - (fnum(bcoins[a].acc_trade_value_24H) || 0));
  const byMove = overlap.slice().sort((a, b) => Math.abs(fnum(bcoins[b].fluctate_rate_24H) || 0) - Math.abs(fnum(bcoins[a].fluctate_rate_24H) || 0));
  const scan = [...new Set([...byVal.slice(0, TOP_BY_VALUE), ...byMove.slice(0, TOP_BY_MOVE)])];

  const mc = {};
  for (const r of paprika.rows) mc[r.symbol] = r;

  let skipped = 0;
  const details = await mapLimit(scan, CONCURRENCY, async (coin) => {
    if (remainingBudget() < 250) {
      skipped += 1;
      errors.push(`deadline skip ${coin}`);
      return { coin, candles: [], oiHist: [] };
    }
    const [candles, oiHist] = await Promise.all([
      bithumbCandles(coin, errors),
      gateOiHist(coin, errors),
    ]);
    return { coin, candles, oiHist };
  });

  const rows = details.map(({ coin, candles, oiHist }) =>
    buildRow(coin, bcoins[coin] || {}, candles, gate[coin], oiHist, mc[coin], usdtKrw, curBar)
  );

  rows.sort((a, b) => b.score - a.score || (b.bith_vol_ratio_max3 || 0) - (a.bith_vol_ratio_max3 || 0) || (b.oi_4h_chg_pct || -1e9) - (a.oi_4h_chg_pct || -1e9));

  const counts = {
    early: rows.filter((r) => r.stage === 'EARLY').length,
    extended: rows.filter((r) => r.stage === 'EXTENDED').length,
    wakeups: rows.filter((r) => r.flags.includes('SPIKE') || r.flags.includes('WATCH')).length,
    vol_gt_mcap: rows.filter((r) => r.flags.includes('VOL>MCAP')).length,
    oi4h_plus: rows.filter((r) => r.flags.includes('OI4H+')).length,
  };

  return {
    meta: {
      run_utc: new Date(now * 1000).toISOString(),
      scanned: scan.length,
      skipped,
      complete: skipped === 0,
      stale: false,
      bithumb_krw_coins: Object.keys(bcoins).length,
      gate_overlap: overlap.length,
      usdt_krw: usdtKrw,
      market_cap_source: `CoinPaprika (${paprika.src})`,
      counts,
      elapsed_ms: Date.now() - t0,
      errors: errors.slice(0, 24),
      note: 'Tracking only. No orders. EARLY = pre-breakout wake-up; EXTENDED = already stretched.',
    },
    rows: rows.map((r, i) => serializeRow(r, i + 1)),
  };
}

function cacheFresh(now) {
  return scanCache.payload && now - scanCache.at < SCAN_TTL_MS;
}

function cacheStaleOk(now) {
  return scanCache.payload && now - scanCache.at < SCAN_TTL_MS + SCAN_SWR_MS;
}

function startScan() {
  if (scanInflight) return scanInflight;
  scanInflight = runScan()
    .then((payload) => {
      if (scanOk(payload)) {
        scanCache = { at: Date.now(), payload };
        failCache = { at: 0, payload: null };
      } else {
        failCache = { at: Date.now(), payload };
      }
      return payload;
    })
    .catch((err) => {
      failCache = {
        at: Date.now(),
        payload: { error: 'scanner failure', detail: String(err && err.message ? err.message : err) },
      };
      throw err;
    })
    .finally(() => {
      scanInflight = null;
    });
  return scanInflight;
}

function staleCopy(payload) {
  return {
    ...payload,
    meta: { ...(payload.meta || {}), stale: true },
  };
}

async function getScanPayload() {
  const now = Date.now();
  if (cacheFresh(now)) return scanCache.payload;
  if (cacheStaleOk(now)) {
    startScan().catch(() => {});
    return scanCache.payload;
  }
  if (failCache.payload && now - failCache.at < FAIL_TTL_MS) {
    return scanCache.payload ? staleCopy(scanCache.payload) : failCache.payload;
  }
  try {
    const payload = await startScan();
    if (scanOk(payload)) return payload;
    if (scanCache.payload) return staleCopy(scanCache.payload);
    return payload;
  } catch (err) {
    if (scanCache.payload) return staleCopy(scanCache.payload);
    throw err;
  }
}

function hasQuery(req) {
  const raw = String((req && req.url) || '');
  const i = raw.indexOf('?');
  return i !== -1 && raw.slice(i + 1).length > 0;
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(204).end();
  }
  if (req.method && req.method !== 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ error: 'method not allowed' });
  }
  if (hasQuery(req)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: 'query parameters are not supported' });
  }

  try {
    const payload = await getScanPayload();
    const ok = scanOk(payload);
    const stale = Boolean(payload && payload.meta && payload.meta.stale);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      ok && !stale
        ? 'public, s-maxage=300, stale-while-revalidate=60'
        : 'public, s-maxage=30, stale-while-revalidate=30'
    );
    res.status(ok ? 200 : 502).json(payload);
  } catch (e) {
    const payload = failCache.payload || { error: 'scanner failure', detail: String(e && e.message ? e.message : e) };
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30');
    res.status(502).json(payload);
  }
};

module.exports.config = { maxDuration: 30 };
module.exports.runScan = runScan;
module.exports.getScanPayload = getScanPayload;
