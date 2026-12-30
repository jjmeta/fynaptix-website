(function (global) {
  'use strict';

  function heatStyle(pct) {
    if (pct == null || isNaN(pct)) {
      return { bg: 'var(--heat-na)', fg: 'var(--heat-on-cool)', step: 'na' };
    }
    if (pct >= 4) return { bg: 'var(--heat-g4)', fg: 'var(--heat-on-hot)', step: 'g4' };
    if (pct >= 2) return { bg: 'var(--heat-g3)', fg: 'var(--heat-on-hot)', step: 'g3' };
    if (pct >= 0.75) return { bg: 'var(--heat-g2)', fg: 'var(--heat-on-hot)', step: 'g2' };
    if (pct > 0.15) return { bg: 'var(--heat-g1)', fg: 'var(--heat-on-cool)', step: 'g1' };
    if (pct >= -0.15) return { bg: 'var(--heat-flat)', fg: 'var(--heat-on-cool)', step: 'flat' };
    if (pct > -0.75) return { bg: 'var(--heat-l1)', fg: 'var(--heat-on-cool)', step: 'l1' };
    if (pct > -2) return { bg: 'var(--heat-l2)', fg: 'var(--heat-on-cool)', step: 'l2' };
    return { bg: 'var(--heat-l3)', fg: 'var(--heat-on-cool)', step: 'l3' };
  }

  function legendHtml() {
    var items = [
      ['var(--heat-g4)', 'Strong gain'],
      ['var(--heat-g2)', 'Gain'],
      ['var(--heat-flat)', 'Flat'],
      ['var(--heat-l2)', 'Loss'],
      ['var(--heat-na)', 'No data']
    ];
    return '<div class="fx-heat-legend" aria-hidden="true">' + items.map(function (it) {
      return '<span class="fx-heat-swatch"><i style="background:' + it[0] + '"></i>' + it[1] + '</span>';
    }).join('') + '</div>';
  }

  function renderTiles(perf, opts) {
    var D = global.FYNBriefData;
    return '<div class="fx-heat-grid">' + perf.sectors.map(function (s) {
      var st = heatStyle(s.changePct);
      var label = opts.shortNames ? s.short : s.name;
      var chg = D.formatPct(s.changePct);
      return '<a class="fx-heat-tile" href="' + s.href + '" style="background:' + st.bg + ';color:' + st.fg + '">'
        + '<span class="fx-heat-name">' + label.replace(/&/g, '&amp;') + '</span>'
        + '<span class="fx-heat-chg">' + chg + '</span></a>';
    }).join('') + '</div>';
  }

  function mount(el, options) {
    if (!el) return Promise.resolve(null);
    var opts = options || {};
    var D = global.FYNBriefData;
    if (!D) {
      el.innerHTML = '<div class="fx-heat-empty">Sector performance is unavailable. <a href="/private/daily-brief/">See today’s brief</a></div>';
      return Promise.resolve(null);
    }
    el.innerHTML = '<div class="fx-heat"><p class="fx-heat-window">Loading sector performance…</p></div>';
    return D.loadHistory().then(function (history) {
      var preferred = opts.window || '1W';
      var state = { history: history, window: preferred };

      function draw(windowKey) {
        var perf = opts.fallback === false
          ? D.sectorPerformance(history, windowKey)
          : (windowKey ? D.sectorPerformance(history, windowKey) : D.availableWindow(history, preferred));
        if (opts.fallback !== false && perf.sessions === 0) perf = D.availableWindow(history, preferred);
        state.window = perf.window;
        var toggle = '';
        if (opts.toggle) {
          toggle = '<div class="fx-heat-toggle" role="group" aria-label="Heatmap window">'
            + ['1D', '1W', '4W'].map(function (w) {
              return '<button type="button" data-window="' + w + '" aria-pressed="' + (perf.window === w ? 'true' : 'false') + '">' + w + '</button>';
            }).join('') + '</div>';
        }
        el.innerHTML = '<div class="fx-heat">'
          + '<div class="fx-heat-toolbar"><span class="fx-heat-window">' + perf.label + '</span>' + toggle + '</div>'
          + renderTiles(perf, opts)
          + legendHtml()
          + '</div>';
        if (opts.toggle) {
          el.querySelectorAll('.fx-heat-toggle button').forEach(function (btn) {
            btn.addEventListener('click', function () { draw(btn.getAttribute('data-window')); });
          });
        }
        if (typeof opts.onRender === 'function') opts.onRender(perf, history);
      }

      var initial = D.availableWindow(history, preferred);
      draw(opts.toggle ? preferred : initial.window);
      return history;
    }).catch(function () {
      el.innerHTML = '<div class="fx-heat-empty">Sector performance could not be loaded. <a href="/private/daily-brief/">See today’s brief</a></div>';
      return null;
    });
  }

  global.FYNHeatmap = { mount: mount, heatStyle: heatStyle };
})(window);
