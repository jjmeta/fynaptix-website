/* Paper-trading dashboard. Reads a published JSON snapshot only.
   No CoinGecko, no exchange APIs, no paid market data. */
(function () {
  "use strict";

  const SNAPSHOT_URL =
    "https://raw.githubusercontent.com/jjmeta/fynaptix-website/bot-data/bots/paper-snapshot.json";
  const SAMPLE_URL = "/bots/data/paper-snapshot.sample.json";
  const REFRESH_MS = 5 * 60 * 1000;
  const STALE_MS = 45 * 60 * 1000;
  const EXPERIMENTAL_IDS = { etf_a4: true, bramo: true };

  const SUPABASE_URL = "https://msnzqkpfznomvykqjvlw.supabase.co";
  const SUPABASE_ANON =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1zbnpxa3Bmem5vbXZ5a3Fqdmx3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA2NDE4NjIsImV4cCI6MjEwNjIxNzg2Mn0.Xt8wRZv-p5lkSFm7dNg6wNwokQ8yxAx5u9doRcuSRzk";
  const _sb = window.supabase?.createClient(SUPABASE_URL, SUPABASE_ANON);

  let refreshTimer = null;
  let started = false;

  function $(id) {
    return document.getElementById(id);
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function num(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number" && isFinite(v)) return v;
    const s = String(v)
      .replace(/[$,%]/g, "")
      .replace(/−/g, "-")
      .trim();
    if (!s) return null;
    const n = Number(s);
    return isFinite(n) ? n : null;
  }

  function fmtUsd(v, digits) {
    const n = num(v);
    if (n == null) return "—";
    const d = digits == null ? 2 : digits;
    const sign = n < 0 ? "−" : "";
    return sign + "$" + Math.abs(n).toLocaleString("en-US", {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }

  function fmtPnl(v) {
    const n = num(v);
    if (n == null) return "—";
    const sign = n > 0 ? "+" : n < 0 ? "−" : "";
    return sign + "$" + Math.abs(n).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function fmtPct(v, signed) {
    const n = num(v);
    if (n == null) return "—";
    const sign = signed === false ? (n < 0 ? "−" : "") : n > 0 ? "+" : n < 0 ? "−" : "";
    return sign + Math.abs(n).toFixed(2) + "%";
  }

  function fmtNum(v, d) {
    const n = num(v);
    if (n == null) return "—";
    return n.toLocaleString("en-US", {
      maximumFractionDigits: d == null ? 4 : d,
    });
  }

  function pnlClass(v) {
    const n = num(v);
    if (n == null || n === 0) return "flat";
    return n > 0 ? "pos" : "neg";
  }

  const MONTHS = {
    Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
    Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
  };

  function parseTime(value) {
    if (!value) return null;
    if (value instanceof Date && !isNaN(value)) return value;
    const s = String(value).trim();
    const iso = Date.parse(s);
    if (!isNaN(iso) && /\d{4}-\d{2}-\d{2}/.test(s)) return new Date(iso);

    let m = s.match(
      /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*(AEST|AEDT|UTC|Z)?$/i
    );
    if (m) {
      const tz = (m[3] || "UTC").toUpperCase();
      const offset = tz === "AEST" ? "+10:00" : tz === "AEDT" ? "+11:00" : "Z";
      const stamp = m[1] + "T" + (m[2].length === 5 ? m[2] + ":00" : m[2]) + offset;
      const d = new Date(stamp);
      return isNaN(d) ? null : d;
    }

    m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{1,2}):(\d{2})$/);
    if (m && MONTHS[m[2]] != null) {
      const year = new Date().getUTCFullYear();
      const d = new Date(Date.UTC(year, MONTHS[m[2]], Number(m[1]), Number(m[3]) - 10, Number(m[4])));
      return isNaN(d) ? null : d;
    }
    return isNaN(iso) ? null : new Date(iso);
  }

  function fmtTime(value) {
    const d = parseTime(value);
    if (!d) return value ? String(value) : "—";
    return d.toLocaleString("en-AU", {
      timeZone: "Australia/Brisbane",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " AEST";
  }

  function bookSection(book) {
    if (book.section) return book.section;
    if (book.status === "retired") return "retired";
    if (EXPERIMENTAL_IDS[book.id]) return "experimental";
    return "active";
  }

  function normPosition(p) {
    if (!p || typeof p !== "object") return null;
    return {
      symbol: p.symbol || p.coin || p.pair || "—",
      side: (p.side || "").toString().toLowerCase(),
      qty: num(p.qty),
      price: num(p.price != null ? p.price : p.last),
      entry: num(p.entry != null ? p.entry : p.entry_fill),
      notional: num(p.notional),
      pnl: num(p.pnl != null ? p.pnl : p.net_pnl),
      pnl_pct: num(p.pnl_pct != null ? p.pnl_pct : p.chg_pct),
    };
  }

  function normTrade(t) {
    if (!t || typeof t !== "object") return null;
    return {
      t: t.t || t.t_utc || t.t_aest || t.exit_aest || t.time || "",
      symbol: t.symbol || t.coin || "—",
      side: t.side || "",
      qty: num(t.qty),
      price: num(t.price != null ? t.price : t.fill != null ? t.fill : t.exit),
      pnl: num(t.pnl != null ? t.pnl : t.net_pnl),
      pnl_pct: num(t.pnl_pct != null ? t.pnl_pct : t.net_pct),
      fee: num(t.fee != null ? t.fee : t.fees),
      reason: t.reason || t.event || "",
    };
  }

  function normCurvePoint(pt) {
    if (!pt || typeof pt !== "object") return null;
    const equity = num(pt.equity != null ? pt.equity : pt.e != null ? pt.e : pt.s);
    if (equity == null) return null;
    return {
      t: pt.t || pt.time || "",
      equity: equity,
      control: num(pt.control != null ? pt.control : pt.c),
    };
  }

  function normControl(c) {
    if (!c || typeof c !== "object") return null;
    return {
      start_equity: num(c.start_equity),
      equity: num(c.equity),
      pnl: num(c.pnl),
      pnl_pct: num(c.pnl_pct),
      peak_equity: num(c.peak_equity),
      drawdown_pct: num(c.drawdown_pct),
      open_positions: (c.open_positions || c.positions || []).map(normPosition).filter(Boolean),
      closed_trades: num(c.closed_trades != null ? c.closed_trades : c.closed),
      wins: num(c.wins),
      win_rate_pct: num(c.win_rate_pct),
      fees: num(c.fees),
      funding: num(c.funding),
    };
  }

  function closedCount(book) {
    if (book.closed_trades != null && typeof book.closed_trades !== "object") {
      return num(book.closed_trades);
    }
    if (Array.isArray(book.closed_trades)) return book.closed_trades.length;
    if (book.closed != null) return num(book.closed);
    if (book.position_closes != null) return num(book.position_closes);
    return null;
  }

  function normBook(raw, detail) {
    const src = Object.assign({}, detail || {}, raw || {});
    const positions = src.open_positions || src.positions || src.strategy_positions || [];
    const trades = Array.isArray(src.recent_trades)
      ? src.recent_trades
      : Array.isArray(src.closed_trades)
        ? src.closed_trades
        : [];
    const curve = (src.curve || []).map(normCurvePoint).filter(Boolean);
    const statusRaw = String(src.status || "").toLowerCase();
    let status = "stopped";
    if (statusRaw === "running" || statusRaw === "stopped" || statusRaw === "retired") {
      status = statusRaw;
    } else if (src.killed) {
      status = "stopped";
    }
    const book = {
      id: src.id || "",
      name: src.name || src.id || "Untitled book",
      market: src.market || "",
      status: status,
      started: src.started || src.started_utc || src.started_aest || "",
      last_update: src.last_update || src.last_update_utc || src.last_update_aest || src.last_tick_aest || "",
      start_equity: num(src.start_equity),
      equity: num(src.equity),
      pnl: num(src.pnl),
      pnl_pct: num(src.pnl_pct),
      peak_equity: num(src.peak_equity),
      drawdown_pct: num(src.drawdown_pct),
      open_positions: (Array.isArray(positions) ? positions : []).map(normPosition).filter(Boolean),
      closed_trades: closedCount(src),
      wins: num(src.wins),
      win_rate_pct: num(src.win_rate_pct),
      fees: num(src.fees),
      funding: num(src.funding),
      control: normControl(src.control),
      curve: curve,
      recent_trades: trades.map(normTrade).filter(Boolean),
      notes: src.notes || src.note || "",
      section: src.section || "",
      holdings: src.holdings || "",
    };
    if (book.pnl == null && book.equity != null && book.start_equity != null) {
      book.pnl = book.equity - book.start_equity;
    }
    if (book.pnl_pct == null && book.pnl != null && book.start_equity) {
      book.pnl_pct = (book.pnl / book.start_equity) * 100;
    }
    if (book.win_rate_pct == null && book.wins != null && book.closed_trades) {
      book.win_rate_pct = (book.wins / book.closed_trades) * 100;
    }
    if (!book.section) book.section = bookSection(book);
    return book;
  }

  function fromLegacySnapshot(raw) {
    const details = {
      bithumb_early: raw.bithumb,
      xsmom_p: raw.xsmom_p,
      xsmom_b: raw.xsmom_b,
    };
    const books = [];
    (raw.books || []).forEach(function (summary) {
      const detail = details[summary.id] || {};
      const merged = Object.assign({}, summary, detail);
      if (summary.id === "bithumb_early" && detail.strategy) {
        Object.assign(merged, detail.strategy);
        merged.control = detail.control;
        merged.curve = detail.curve;
        merged.open_positions = detail.strategy_positions;
        merged.recent_trades = (detail.closed_trades || []).filter(function (t) {
          return !t.book || t.book === "Strategy";
        });
        merged.status = "retired";
        merged.section = "retired";
      }
      books.push(normBook(merged));
    });
    (raw.inactive || []).forEach(function (item) {
      books.push(
        normBook({
          id: item.id,
          name: item.name,
          status: "stopped",
          equity: item.equity,
          last_update: item.state_written_aest || item.last_scout_aest,
          closed_trades: item.closed,
          pnl: item.realized_pnl,
          notes: item.note,
          holdings: item.holdings,
          section: "experimental",
        })
      );
    });
    return {
      updated: raw.updated_utc || raw.updated_aest || "",
      paper_only: raw.paper_only !== false,
      books: books,
    };
  }

  function normalizeSnapshot(raw) {
    if (!raw || typeof raw !== "object") {
      return { updated: "", paper_only: true, books: [] };
    }
    const books = Array.isArray(raw.books) ? raw.books : [];
    const looksLegacy =
      raw.xsmom_p ||
      raw.bithumb ||
      (books[0] && books[0].started_aest && !books[0].curve && raw.updated_aest);
    if (looksLegacy) return fromLegacySnapshot(raw);
    return {
      updated: raw.updated_utc || raw.updated_aest || raw.updated || "",
      paper_only: raw.paper_only !== false,
      books: books.map(function (b) {
        return normBook(b);
      }),
    };
  }

  function sparkline(curve) {
    if (!curve || curve.length < 2) {
      return '<div class="chart-empty">No equity curve yet</div>';
    }
    const w = 320;
    const h = 88;
    const pad = 6;
    const ys = [];
    curve.forEach(function (p) {
      ys.push(p.equity);
      if (p.control != null) ys.push(p.control);
    });
    let min = Math.min.apply(null, ys);
    let max = Math.max.apply(null, ys);
    if (min === max) {
      min -= 1;
      max += 1;
    }
    function xy(i, v) {
      const x = pad + (i / (curve.length - 1)) * (w - pad * 2);
      const y = pad + (1 - (v - min) / (max - min)) * (h - pad * 2);
      return x.toFixed(1) + "," + y.toFixed(1);
    }
    const eq = curve.map(function (p, i) { return xy(i, p.equity); }).join(" ");
    const hasControl = curve.some(function (p) { return p.control != null; });
    const ctrl = hasControl
      ? curve
          .map(function (p, i) {
            return xy(i, p.control != null ? p.control : p.equity);
          })
          .join(" ")
      : "";
    const last = curve[curve.length - 1].equity;
    const first = curve[0].equity;
    const stroke = last >= first ? "var(--gain)" : "var(--loss)";
    return (
      '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      (hasControl
        ? '<polyline fill="none" stroke="var(--fx-muted)" stroke-width="1.4" points="' + ctrl + '"/>'
        : "") +
      '<polyline fill="none" stroke="' + stroke + '" stroke-width="2" points="' + eq + '"/>' +
      "</svg>"
    );
  }

  function positionsTable(rows) {
    if (!rows || !rows.length) return '<div class="empty">No open positions</div>';
    const body = rows
      .map(function (p) {
        return (
          "<tr><td>" + esc(p.symbol) + "</td><td>" + esc(p.side || "—") +
          "</td><td>" + fmtNum(p.qty, 4) + "</td><td>" + fmtUsd(p.price, p.price != null && p.price < 1 ? 6 : 2) +
          "</td><td>" + fmtUsd(p.notional) + "</td><td class=\"" + pnlClass(p.pnl) + "\">" +
          (p.pnl == null ? "—" : fmtPnl(p.pnl)) + "</td></tr>"
        );
      })
      .join("");
    return (
      '<div class="table-scroll"><table><thead><tr><th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Notional</th><th>P&amp;L</th></tr></thead><tbody>' +
      body +
      "</tbody></table></div>"
    );
  }

  function tradesTable(rows) {
    if (!rows || !rows.length) return '<div class="empty">No recent trades</div>';
    const body = rows
      .slice(0, 20)
      .map(function (t) {
        return (
          "<tr><td>" + esc(fmtTime(t.t)) + "</td><td>" + esc(t.symbol) +
          "</td><td>" + esc(t.side || "—") + "</td><td>" +
          (t.price == null ? "—" : fmtUsd(t.price, t.price < 1 ? 6 : 2)) +
          "</td><td class=\"" + pnlClass(t.pnl) + "\">" +
          (t.pnl == null ? "—" : fmtPnl(t.pnl)) +
          "</td><td>" + esc(t.reason || "—") + "</td></tr>"
        );
      })
      .join("");
    return (
      '<div class="table-scroll"><table><thead><tr><th>Time</th><th>Symbol</th><th>Side</th><th>Price</th><th>P&amp;L</th><th>Reason</th></tr></thead><tbody>' +
      body +
      "</tbody></table></div>"
    );
  }

  function renderBookCard(book) {
    const openCount = book.open_positions.length;
    const wr =
      book.win_rate_pct != null
        ? fmtPct(book.win_rate_pct).replace("+", "")
        : "—";
    const control = book.control
      ? '<div class="control-box">Control equity <strong>' +
        fmtUsd(book.control.equity) +
        '</strong> · P&amp;L <span class="' +
        pnlClass(book.control.pnl) +
        '">' +
        fmtPnl(book.control.pnl) +
        " (" +
        fmtPct(book.control.pnl_pct) +
        ")</span></div>"
      : "";
    const legend = book.control || (book.curve || []).some(function (p) { return p.control != null; })
      ? '<div class="legend"><span><i style="background:var(--gain)"></i>Strategy</span><span><i style="background:var(--fx-muted)"></i>Control</span></div>'
      : "";
    return (
      '<article class="book-card ' + esc(book.section) + '" data-book="' + esc(book.id) + '">' +
      '<div class="book-hdr"><div><div class="book-name">' + esc(book.name) +
      '</div><div class="book-mkt">' + esc(book.market || "Paper book") +
      (book.started ? " · started " + esc(fmtTime(book.started)) : "") +
      '</div></div><span class="status ' + esc(book.status) + '">' + esc(book.status) +
      "</span></div>" +
      '<div class="book-eq"><div class="eq-val">' + fmtUsd(book.equity) +
      '</div><div class="eq-pnl"><div class="big ' + pnlClass(book.pnl) + '">' +
      fmtPnl(book.pnl) + '</div><div class="' + pnlClass(book.pnl_pct) + '">' +
      fmtPct(book.pnl_pct) + "</div></div></div>" +
      '<div class="chart-wrap">' + sparkline(book.curve) + "</div>" +
      legend +
      control +
      '<div class="stats">' +
      '<div class="stat"><div class="stat-lbl">Drawdown</div><div class="stat-val ' +
      pnlClass(book.drawdown_pct) + '">' + fmtPct(book.drawdown_pct, false) + "</div></div>" +
      '<div class="stat"><div class="stat-lbl">Open</div><div class="stat-val">' +
      (openCount || (book.open_positions ? openCount : "—")) + "</div></div>" +
      '<div class="stat"><div class="stat-lbl">Closed</div><div class="stat-val">' +
      (book.closed_trades == null ? "—" : book.closed_trades) + "</div></div>" +
      '<div class="stat"><div class="stat-lbl">Win rate</div><div class="stat-val">' + wr + "</div></div>" +
      '<div class="stat"><div class="stat-lbl">Fees</div><div class="stat-val">' + fmtUsd(book.fees) + "</div></div>" +
      '<div class="stat"><div class="stat-lbl">Funding</div><div class="stat-val ' +
      pnlClass(book.funding) + '">' + (book.funding == null ? "—" : fmtPnl(book.funding)) + "</div></div>" +
      '<div class="stat"><div class="stat-lbl">Peak</div><div class="stat-val">' + fmtUsd(book.peak_equity) + "</div></div>" +
      '<div class="stat"><div class="stat-lbl">Start</div><div class="stat-val">' + fmtUsd(book.start_equity) + "</div></div>" +
      "</div>" +
      (book.notes || book.holdings
        ? '<div class="book-notes">' + esc(book.notes || "") +
          (book.holdings ? " Holdings: " + esc(book.holdings) : "") + "</div>"
        : "") +
      '<div class="book-foot">Last update ' + esc(fmtTime(book.last_update)) + "</div>" +
      "</article>"
    );
  }

  function renderDetail(book) {
    return (
      '<div class="detail" id="detail-' + esc(book.id) + '">' +
      '<div class="detail-hdr"><div class="detail-title">' + esc(book.name) +
      '</div><div class="section-sub">' + book.open_positions.length +
      " open · " + (book.recent_trades.length || 0) + " recent trades</div></div>" +
      '<div class="tables"><div class="table-pane"><div class="pane-lbl">Open positions</div>' +
      positionsTable(book.open_positions) +
      '</div><div class="table-pane"><div class="pane-lbl">Recent trades</div>' +
      tradesTable(book.recent_trades) +
      "</div></div></div>"
    );
  }

  function overviewFrom(books) {
    const active = books.filter(function (b) { return b.section === "active"; });
    let equity = 0, start = 0, open = 0, running = 0, fees = 0, funding = 0;
    let eqN = 0, startN = 0;
    active.forEach(function (b) {
      if (b.equity != null) { equity += b.equity; eqN++; }
      if (b.start_equity != null) { start += b.start_equity; startN++; }
      open += b.open_positions.length;
      if (b.status === "running") running++;
      if (b.fees != null) fees += b.fees;
      if (b.funding != null) funding += b.funding;
    });
    const pnl = eqN && startN ? equity - start : null;
    const pnlPct = pnl != null && start ? (pnl / start) * 100 : null;
    return { equity: eqN ? equity : null, start: startN ? start : null, pnl: pnl, pnlPct: pnlPct, open: open, running: running, books: active.length, fees: fees, funding: funding };
  }

  function renderOverview(ov) {
    $("overview").innerHTML =
      '<div class="ov-card"><div class="ov-lbl">Equity</div><div class="ov-val">' +
      fmtUsd(ov.equity) + '</div><div class="ov-sub">Start ' + fmtUsd(ov.start) + "</div></div>" +
      '<div class="ov-card"><div class="ov-lbl">P&amp;L</div><div class="ov-val ' +
      pnlClass(ov.pnl) + '">' + fmtPnl(ov.pnl) + '</div><div class="ov-sub ' +
      pnlClass(ov.pnlPct) + '">' + fmtPct(ov.pnlPct) + "</div></div>" +
      '<div class="ov-card"><div class="ov-lbl">Open positions</div><div class="ov-val">' +
      ov.open + '</div><div class="ov-sub">' + ov.running + " running / " + ov.books + " books</div></div>" +
      '<div class="ov-card"><div class="ov-lbl">Fees / funding</div><div class="ov-val">' +
      fmtUsd(ov.fees) + '</div><div class="ov-sub">Funding ' + fmtPnl(ov.funding) + "</div></div>";
  }

  function setChip(id, on) {
    const el = $(id);
    if (el) el.hidden = !on;
  }

  function render(snapshot, meta) {
    const books = snapshot.books || [];
    const active = books.filter(function (b) { return b.section === "active"; });
    const retired = books.filter(function (b) { return b.section === "retired"; });
    const experimental = books.filter(function (b) { return b.section === "experimental"; });

    renderOverview(overviewFrom(books));
    $("active-books").innerHTML = active.map(renderBookCard).join("") || '<div class="empty">No active books in this snapshot.</div>';
    $("active-details").innerHTML = active.map(renderDetail).join("");

    $("retired-section").hidden = !retired.length;
    $("retired-books").innerHTML = retired.map(renderBookCard).join("");
    $("retired-details").innerHTML = retired.map(renderDetail).join("");
    $("retired-sub").textContent = retired.length
      ? retired.map(function (b) { return b.name; }).join(", ")
      : "";

    $("exp-section").hidden = !experimental.length;
    $("exp-books").innerHTML = experimental.map(renderBookCard).join("");

    const updatedDate = parseTime(snapshot.updated);
    const ageMs = updatedDate ? Date.now() - updatedDate.getTime() : null;
    const stale = ageMs != null && ageMs > STALE_MS;
    $("meta-updated").textContent = "Updated " + fmtTime(snapshot.updated);
    $("meta-source").textContent = meta.sample ? "Source sample snapshot" : "Source bot-data branch";
    $("chip-source").innerHTML = meta.sample
      ? '<span class="dot"></span>Sample'
      : '<span class="dot"></span>Live snapshot';
    setChip("chip-sample", !!meta.sample);
    setChip("chip-stale", !!stale);

    const notices = [];
    if (meta.sample) {
      notices.push('<div class="notice sample">Showing <strong>sample data</strong>. The live <code>bot-data</code> snapshot could not be loaded yet.</div>');
    }
    if (stale) {
      notices.push('<div class="notice stale">Snapshot is stale — last update is older than 45 minutes.</div>');
    }
    if (snapshot.paper_only === false) {
      notices.push('<div class="notice">Snapshot is not marked paper-only. Treat figures with caution.</div>');
    }
    $("notices").innerHTML = notices.join("");
  }

  async function fetchJson(url) {
    const bust = url + (url.indexOf("?") >= 0 ? "&" : "?") + "t=" + Date.now();
    const res = await fetch(bust, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  async function loadSnapshot() {
    try {
      const raw = await fetchJson(SNAPSHOT_URL);
      render(normalizeSnapshot(raw), { sample: false });
    } catch (err) {
      try {
        const raw = await fetchJson(SAMPLE_URL);
        render(normalizeSnapshot(raw), { sample: true, error: String(err && err.message ? err.message : err) });
      } catch (err2) {
        $("notices").innerHTML = '<div class="notice stale">Could not load snapshot or sample data.</div>';
      }
    }
  }

  function showApp() {
    $("auth-wall").hidden = true;
    $("app-root").hidden = false;
    if (!started) {
      started = true;
      loadSnapshot();
      refreshTimer = setInterval(loadSnapshot, REFRESH_MS);
    }
  }

  function showWall() {
    $("auth-wall").hidden = false;
    $("app-root").hidden = true;
  }

  window.signIn = async function signIn() {
    const email = ($("auth-email").value || "").trim();
    const password = $("auth-password").value || "";
    if (!email || !password) return;
    const btn = $("auth-btn");
    const err = $("auth-err");
    btn.disabled = true;
    btn.textContent = "Signing in…";
    err.textContent = "";
    try {
      const result = await _sb.auth.signInWithPassword({ email: email, password: password });
      if (result.error) {
        err.textContent = result.error.message;
        btn.disabled = false;
        btn.textContent = "Sign in";
      } else if (result.data && result.data.session) {
        showApp();
      } else {
        err.textContent = "No session returned.";
        btn.disabled = false;
        btn.textContent = "Sign in";
      }
    } catch (e) {
      err.textContent = "Error: " + (e.message || e);
      btn.disabled = false;
      btn.textContent = "Sign in";
    }
  };

  if (_sb) {
    _sb.auth.onAuthStateChange(function (event, session) {
      if (event === "SIGNED_IN" && session) showApp();
      if (event === "SIGNED_OUT") showWall();
    });
    _sb.auth.getSession().then(function (res) {
      if (res.data && res.data.session) showApp();
      else showWall();
    });
  } else {
    showApp();
  }
})();
