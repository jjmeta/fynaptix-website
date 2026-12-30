(function (global) {
  'use strict';

  var DATA_BASE = '/private/data/daily-brief/';

  var SECTORS = [
    { id: 'ai', name: 'AI & Compute', short: 'AI & Compute', href: '/private/ai.html', aliases: ['AI & Compute'] },
    { id: 'robotics', name: 'Robotics', short: 'Robotics', href: '/private/robotics.html', aliases: ['Robotics'] },
    { id: 'defense', name: 'Defense Tech', short: 'Defense Tech', href: '/private/defense.html', aliases: ['Defense Tech'] },
    { id: 'nuclear', name: 'Nuclear & SMRs', short: 'Nuclear & SMRs', href: '/private/nuclear.html', aliases: ['Nuclear & SMRs'] },
    { id: 'minerals', name: 'Critical Minerals', short: 'Critical Minerals', href: '/private/minerals.html', aliases: ['Critical Minerals'] },
    { id: 'space', name: 'Space Economy', short: 'Space Economy', href: '/private/space.html', aliases: ['Space Economy'] },
    { id: 'storage', name: 'Energy Storage', short: 'Energy Storage', href: '/private/storage.html', aliases: ['Energy Storage'] },
    { id: 'biotech', name: 'AI Biotech & Multiomics', short: 'AI Biotech', href: '/private/biotech.html', aliases: ['AI Biotech & Multiomics', 'AI Biotech'] },
    { id: 'quantum', name: 'Quantum', short: 'Quantum', href: '/private/quantum.html', aliases: ['Quantum'] },
    { id: 'power', name: 'Power & Grid Infrastructure', short: 'Power & Grid', href: '/private/power.html', aliases: ['Power & Grid Infrastructure', 'Power & Grid'] },
    { id: 'cyber', name: 'Cybersecurity & AI Security', short: 'Cybersecurity', href: '/private/cyber.html', aliases: ['Cybersecurity & AI Security', 'Cybersecurity'] },
    { id: 'datacenters', name: 'Data Centres & Networking', short: 'Data Centres', href: '/private/datacenters.html', aliases: ['Data Centres & Networking', 'Data Centers & Networking'] },
    { id: 'digital', name: 'Digital Assets & Tokenisation', short: 'Digital Assets', href: '/private/digital.html', aliases: ['Digital Assets & Tokenisation', 'Digital Assets & Tokenization'] },
    { id: 'mobility', name: 'Autonomous Mobility', short: 'Autonomous Mobility', href: '/private/mobility.html', aliases: ['Autonomous Mobility'] }
  ];

  function loadJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('Could not load ' + url);
      return r.json();
    });
  }

  function canonName(name) {
    var n = String(name || '');
    for (var i = 0; i < SECTORS.length; i++) {
      if (SECTORS[i].aliases.indexOf(n) >= 0) return SECTORS[i].name;
    }
    return n;
  }

  function sectorAvg(sector) {
    var tickers = (sector && sector.tickers) || [];
    var vals = tickers.map(function (t) { return Number(t.changePct); }).filter(function (n) { return !isNaN(n); });
    if (!vals.length) return null;
    return vals.reduce(function (s, n) { return s + n; }, 0) / vals.length;
  }

  function dayMap(brief) {
    var map = {};
    (brief.sectors || []).forEach(function (s) {
      var avg = sectorAvg(s);
      if (avg == null) return;
      map[canonName(s.name)] = avg;
    });
    return map;
  }

  function allTickers(brief) {
    return (brief.sectors || []).reduce(function (list, s) {
      return list.concat((s.tickers || []).map(function (t) {
        return {
          ticker: t.ticker,
          name: t.note || t.ticker,
          sector: canonName(t.sector || s.name),
          price: t.price,
          changePct: Number(t.changePct),
          note: t.note || ''
        };
      }));
    }, []);
  }

  function compound(values) {
    if (!values.length) return null;
    var acc = 1;
    values.forEach(function (pct) { acc *= (1 + pct / 100); });
    return (acc - 1) * 100;
  }

  function parseDate(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return null;
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  function daysBetween(a, b) {
    var da = parseDate(a), db = parseDate(b);
    if (!da || !db) return 0;
    return Math.round((db - da) / 86400000);
  }

  function windowFiles(briefs, latest, maxDays) {
    return (briefs || []).filter(function (b) {
      var delta = daysBetween(b.date, latest);
      return delta >= 0 && delta < maxDays;
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  }

  function formatPct(n) {
    if (n == null || isNaN(n)) return '—';
    var sign = n > 0 ? '+' : '';
    return sign + Number(n).toFixed(1) + '%';
  }

  function formatAsOf(brief, index) {
    if (brief && brief.scanDate) return brief.scanDate;
    if (brief && brief.date) return brief.date;
    if (index && index.latest) return index.latest;
    return '';
  }

  function headline(brief) {
    if (brief && brief.themes && brief.themes[0] && brief.themes[0].title) return brief.themes[0].title;
    if (brief && brief.summary) {
      var cut = brief.summary.split(/(?<=\.)\s/)[0];
      return cut || brief.summary;
    }
    return '';
  }

  function loadHistory() {
    return loadJson(DATA_BASE + 'index.json').then(function (index) {
      var latest = index.latest;
      var entries = (index.briefs || []).slice();
      if (!latest && entries[0]) latest = entries[0].date;
      if (!latest) throw new Error('No daily brief published');
      return Promise.all(entries.map(function (entry) {
        var file = entry.file || (entry.date + '.json');
        return loadJson(DATA_BASE + file).then(function (brief) {
          return { date: entry.date || brief.date, brief: brief, entry: entry };
        }).catch(function () { return null; });
      })).then(function (rows) {
        var days = rows.filter(Boolean).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
        var latestRow = days.filter(function (d) { return d.date === latest; })[0] || days[days.length - 1];
        if (!latestRow) throw new Error('Latest brief missing');
        return { index: index, latest: latestRow.date, brief: latestRow.brief, days: days };
      });
    });
  }

  function sectorPerformance(history, windowKey) {
    var latest = history.latest;
    var key = windowKey || '1W';
    var maxDays = key === '1D' ? 1 : key === '4W' ? 28 : 7;
    var selected = history.days.filter(function (d) {
      var delta = daysBetween(d.date, latest);
      return delta >= 0 && delta < maxDays;
    });
    if (key === '1D') {
      selected = history.days.filter(function (d) { return d.date === latest; });
    }
    var maps = selected.map(function (d) { return { date: d.date, map: dayMap(d.brief) }; });
    var covered = maps.map(function (m) { return m.date; });
    var sectors = SECTORS.map(function (s) {
      var series = [];
      maps.forEach(function (m) {
        if (m.map[s.name] != null) series.push(m.map[s.name]);
      });
      var value = key === '1D'
        ? (maps[0] && maps[0].map[s.name] != null ? maps[0].map[s.name] : null)
        : compound(series);
      if (key !== '1D' && !series.length) value = null;
      return {
        id: s.id,
        name: s.name,
        short: s.short,
        href: s.href,
        changePct: value,
        sessions: series.length
      };
    });
    var label;
    if (!covered.length) label = 'No sessions';
    else if (key === '1D' || covered.length === 1) label = '1D · ' + covered[covered.length - 1];
    else label = covered.length + ' sessions · ' + covered[0] + ' to ' + covered[covered.length - 1];
    return { window: key, label: label, sessions: covered.length, from: covered[0] || null, to: covered[covered.length - 1] || null, sectors: sectors };
  }

  function availableWindow(history, preferred) {
    var order = preferred === '1D' ? ['1D', '1W', '4W'] : preferred === '4W' ? ['4W', '1W', '1D'] : ['1W', '1D', '4W'];
    for (var i = 0; i < order.length; i++) {
      var perf = sectorPerformance(history, order[i]);
      if (perf.sessions > 0) return perf;
    }
    return sectorPerformance(history, preferred || '1W');
  }

  function topMovers(brief, n) {
    return allTickers(brief).filter(function (t) { return !isNaN(t.changePct); })
      .sort(function (a, b) { return b.changePct - a.changePct; })
      .slice(0, n || 5);
  }

  var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

  function parseWhen(when, briefDate) {
    var text = String(when || '');
    var match = text.match(/(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{4}))?/);
    if (!match) return null;
    var month = MONTHS[match[2].toLowerCase()];
    if (month == null) return null;
    var base = parseDate(briefDate) || new Date();
    var year = match[3] ? +match[3] : base.getUTCFullYear();
    if (!match[3] && month < base.getUTCMonth()) year += 1;
    return new Date(Date.UTC(year, month, +match[1]));
  }

  function catalysts(brief, n, days) {
    var list = ((brief && brief.upcoming) || []).slice();
    if (days) {
      var start = parseDate(brief && brief.date);
      if (start) {
        var end = new Date(start.getTime() + days * 86400000);
        list = list.filter(function (item) {
          var when = parseWhen(item.when, brief.date);
          if (!when) return true;
          return when >= start && when <= end;
        });
      }
    }
    return list.slice(0, n || 4);
  }

  global.FYNBriefData = {
    SECTORS: SECTORS,
    loadJson: loadJson,
    loadHistory: loadHistory,
    sectorPerformance: sectorPerformance,
    availableWindow: availableWindow,
    topMovers: topMovers,
    catalysts: catalysts,
    headline: headline,
    formatPct: formatPct,
    formatAsOf: formatAsOf,
    allTickers: allTickers,
    sectorAvg: sectorAvg,
    canonName: canonName
  };
})(window);
