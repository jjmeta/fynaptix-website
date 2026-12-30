(function () {
  'use strict';

  var burger = document.getElementById('lp-burger');
  var mobileNav = document.getElementById('lp-mobile-nav');
  var scrim = document.getElementById('lp-scrim');
  var closeBtn = document.getElementById('lp-mobile-close');
  if (burger && mobileNav && scrim) {
    var open = function () { mobileNav.classList.add('open'); scrim.classList.add('open'); burger.setAttribute('aria-expanded', 'true'); };
    var close = function () { mobileNav.classList.remove('open'); scrim.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); };
    burger.addEventListener('click', open);
    if (closeBtn) closeBtn.addEventListener('click', close);
    scrim.addEventListener('click', close);
    mobileNav.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', close); });
  }

  function fallback(id) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = '<p class="lp-brief-fallback"><a href="/private/daily-brief/">See today\'s brief</a></p>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  var D = window.FYNBriefData;
  if (!D) {
    fallback('lp-today-body');
    fallback('lp-catalysts-body');
    fallback('lp-movers-body');
  } else {
    D.loadHistory().then(function (history) {
      var brief = history.brief;
      var asof = document.getElementById('lp-asof');
      if (asof) asof.textContent = 'As of ' + D.formatAsOf(brief, history.index);

      var today = document.getElementById('lp-today-body');
      if (today) {
        today.innerHTML = '<p class="lp-brief-headline">' + esc(D.headline(brief)) + '</p>'
          + '<p class="lp-brief-takeaway">' + esc(brief.summary || '') + '</p>';
      }

      var cats = D.catalysts(brief, 4, 7);
      var catBody = document.getElementById('lp-catalysts-body');
      if (catBody) {
        if (!cats.length) fallback('lp-catalysts-body');
        else catBody.innerHTML = '<ul class="lp-brief-list">' + cats.map(function (c) {
          return '<li>' + esc(c.when) + ' – ' + esc(c.title) + '</li>';
        }).join('') + '</ul>';
      }

      var movers = D.topMovers(brief, 3);
      var losers = D.allTickers(brief).filter(function (t) { return !isNaN(t.changePct); })
        .sort(function (a, b) { return a.changePct - b.changePct; });
      var rows = movers.slice();
      if (losers[0] && rows.every(function (r) { return r.ticker !== losers[0].ticker; })) rows.push(losers[0]);
      var mv = document.getElementById('lp-movers-body');
      if (mv) {
        if (!rows.length) fallback('lp-movers-body');
        else mv.innerHTML = '<ul class="lp-brief-list">' + rows.slice(0, 4).map(function (t) {
          var cls = t.changePct > 0 ? 'up' : t.changePct < 0 ? 'dn' : '';
          return '<li class="lp-mover-row"><strong>' + esc(t.ticker) + '</strong><span class="' + cls + '">' + D.formatPct(t.changePct) + '</span></li>';
        }).join('') + '</ul>';
      }
    }).catch(function () {
      fallback('lp-today-body');
      fallback('lp-catalysts-body');
      fallback('lp-movers-body');
    });
  }

  if (window.FYNHeatmap) {
    window.FYNHeatmap.mount(document.getElementById('lp-heatmap'), {
      window: '1W',
      shortNames: true,
      toggle: false,
      fallback: true,
      onRender: function (perf) {
        var sub = document.getElementById('lp-glance-sub');
        if (!sub) return;
        if (perf.window === '1W' && perf.sessions >= 5) sub.textContent = 'This week\'s performance across 14 sectors';
        else sub.textContent = 'Performance across 14 sectors · ' + perf.label;
      }
    });
  }
})();
