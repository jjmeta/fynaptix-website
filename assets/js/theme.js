(function () {
  'use strict';

  function current() {
    var t = document.documentElement.getAttribute('data-theme');
    return t === 'light' ? 'light' : 'dark';
  }

  function apply(theme) {
    var next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('fyn-theme', next); } catch (e) {}
    document.querySelectorAll('.fx-theme-toggle').forEach(function (btn) {
      labelButton(btn, next);
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#0E0E0E' : '#F6F4F0');
  }

  function makeButton() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-theme-toggle';
    btn.addEventListener('click', function () {
      apply(current() === 'dark' ? 'light' : 'dark');
    });
    labelButton(btn, current());
    return btn;
  }

  function labelButton(btn, theme) {
    var next = theme === 'light' ? 'light' : 'dark';
    btn.setAttribute('aria-pressed', next === 'light' ? 'true' : 'false');
    btn.setAttribute('aria-label', next === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    if (btn.textContent !== (next === 'dark' ? 'Light' : 'Dark')) {
      btn.textContent = next === 'dark' ? 'Light' : 'Dark';
    }
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    var node = el;
    while (node && node.nodeType === 1) {
      if (node.hasAttribute('hidden')) return false;
      var style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
      node = node.parentElement;
    }
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function place(parent, before) {
    if (!parent || parent.querySelector('.fx-theme-toggle')) return;
    var btn = makeButton();
    if (before) parent.insertBefore(btn, before);
    else parent.appendChild(btn);
  }

  function ensureHomeLink(container) {
    if (!container) return;
    if (container.querySelector('.fx-home-link, a[href="/"]')) return;
    var a = document.createElement('a');
    a.className = 'fx-home-link';
    a.href = '/';
    a.textContent = '← Home';
    container.appendChild(a);
  }

  function wireBrand(el) {
    if (!el) return;
    if (el.tagName === 'A') {
      el.setAttribute('href', '/');
      if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', 'Fynaptix home');
      return;
    }
    if (el.querySelector('a[href="/"]')) return;
    var link = document.createElement('a');
    link.href = '/';
    link.className = (el.className ? el.className + ' ' : '') + 'fx-brand-home';
    link.setAttribute('aria-label', 'Fynaptix home');
    link.style.cssText = 'color:inherit;text-decoration:none;display:flex;align-items:center;gap:8px;';
    while (el.firstChild) link.appendChild(el.firstChild);
    el.appendChild(link);
  }

  function ensureHomeRoutes() {
    document.querySelectorAll('.lp-brand, .hub-brand, .sidebar-logo, .tn-brand, .nav-logo, .topbar-logo, .sb-brand-top').forEach(wireBrand);

    document.querySelectorAll('.sb-brand').forEach(function (brand) {
      var top = brand.querySelector('.sb-brand-top');
      if (top) wireBrand(top);
      else wireBrand(brand);
      ensureHomeLink(brand);
    });

    document.querySelectorAll('.hub-sidebar-inner, .sidebar, .tn-sb-inner').forEach(function (side) {
      var brand = side.querySelector('.hub-brand, .sidebar-logo, .tn-brand, .sb-brand');
      if (brand && brand.tagName === 'A') brand.setAttribute('href', '/');
      if (side.querySelector('.fx-home-link, a[href="/"]')) return;
      var footer = side.querySelector('.hub-sidebar-footer, .sidebar-footer, .tn-sb-footer, .sb-footer');
      ensureHomeLink(footer || side);
    });

    document.querySelectorAll('.lp-mobile-nav').forEach(function (nav) {
      if (nav.querySelector('a[href="/"]')) return;
      var a = document.createElement('a');
      a.href = '/';
      a.className = 'fx-home-link fx-home-nav';
      a.textContent = '← Home';
      nav.insertBefore(a, nav.firstChild);
    });

    if (!document.querySelector('a[href="/"]')) {
      var fallback = document.createElement('a');
      fallback.href = '/';
      fallback.className = 'fx-home-link';
      fallback.textContent = '← Home';
      fallback.style.cssText = 'position:fixed;top:12px;left:12px;z-index:500;background:var(--fx-surface);padding:8px 10px;border:1px solid var(--fx-border);';
      document.body.appendChild(fallback);
    }
  }

  function mountToggle() {
    var lpHeader = document.querySelector('.lp-header');
    if (lpHeader && !lpHeader.querySelector(':scope > .fx-theme-toggle')) {
      var headerBtn = makeButton();
      var burger = lpHeader.querySelector('.lp-burger');
      if (burger) lpHeader.insertBefore(headerBtn, burger);
      else lpHeader.appendChild(headerBtn);
    }

    var lpNav = document.querySelector('.lp-nav');
    if (lpNav) place(lpNav, lpNav.querySelector('.lp-nav-subscribe'));

    var mobile = document.querySelector('.lp-mobile-nav');
    if (mobile) place(mobile);

    document.querySelectorAll('.hub-sidebar-inner').forEach(function (side) {
      if (side.querySelector(':scope > .fx-hub-theme-toggle')) return;
      var btn = makeButton();
      btn.classList.add('fx-hub-theme-toggle');
      var anchor = side.querySelector('.fx-home-link') || side.querySelector('.hub-brand');
      if (anchor) side.insertBefore(btn, anchor.nextSibling);
      else side.insertBefore(btn, side.firstChild);
    });

    document.querySelectorAll('.hub-sidebar-footer, .sidebar-footer, .sb-footer, .tn-sb-footer').forEach(function (el) {
      place(el);
    });

    var hubTop = document.querySelector('.topbar-right, .topbar');
    if (hubTop && !document.querySelector('.hub-sidebar .fx-theme-toggle, .sidebar .fx-theme-toggle')) place(hubTop);

    var authWall = document.getElementById('auth-wall');
    if (authWall && isVisible(authWall)) place(authWall.querySelector('.auth-hdr') || authWall);

    var botsHeader = document.querySelector('.page-header .ph-inner, .page-header, header');
    if (botsHeader && isVisible(botsHeader) && !visibleToggle()) place(botsHeader);

    if (!visibleToggle()) {
      var fallback = document.createElement('div');
      fallback.className = 'fx-theme-fallback';
      fallback.style.cssText = 'position:fixed;top:12px;right:12px;z-index:400;';
      fallback.appendChild(makeButton());
      document.body.appendChild(fallback);
    } else {
      var fallbackWrap = document.querySelector('.fx-theme-fallback');
      if (fallbackWrap && visibleToggle() && visibleToggle() !== fallbackWrap.querySelector('.fx-theme-toggle')) {
        fallbackWrap.remove();
      }
    }
  }

  function visibleToggle() {
    var found = null;
    document.querySelectorAll('.fx-theme-toggle').forEach(function (btn) {
      if (!found && isVisible(btn)) found = btn;
    });
    return found;
  }

  function mount() {
    apply(current());
    ensureHomeRoutes();
    mountToggle();
    apply(current());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  var scheduled = false;
  function scheduleMount() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () {
      scheduled = false;
      ensureHomeRoutes();
      mountToggle();
      apply(current());
    }, 50);
  }
  var obs = new MutationObserver(scheduleMount);
  obs.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden']
  });
  window.addEventListener('resize', scheduleMount);
})();
