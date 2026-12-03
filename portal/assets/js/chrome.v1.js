/* Deals Trend — shared chrome behaviour for the portal shells.
   Only three jobs: open/close the mobile nav, mark the current page, and keep the
   header honest when the visitor lands with a query. No dependencies. */
(function () {
  'use strict';

  var burger = document.querySelector('[data-sm-burger]');
  var nav = document.getElementById('sm-nav');

  if (burger && nav) {
    var setOpen = function (open) {
      nav.classList.toggle('is-open', open);
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    burger.addEventListener('click', function () {
      setOpen(burger.getAttribute('aria-expanded') !== 'true');
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && nav.classList.contains('is-open')) {
        setOpen(false);
        burger.focus();
      }
    });

    document.addEventListener('click', function (ev) {
      if (!nav.classList.contains('is-open')) return;
      if (nav.contains(ev.target) || burger.contains(ev.target)) return;
      setOpen(false);
    });
  }

  // Highlight the header/nav link for the page being viewed, without hard-coding
  // aria-current per page (keeps the header markup byte-identical everywhere).
  var here = location.pathname.replace(/index\.html$/, '');
  var links = document.querySelectorAll('.sm-header a[href], .sm-navrow a[href], .smf-col a[href]');
  Array.prototype.forEach.call(links, function (a) {
    var path;
    try { path = new URL(a.href, location.origin).pathname; } catch (e) { return; }
    if (path === here && here !== '/') {
      if (a.closest('.sm-navrow') || a.closest('.sm-header')) a.setAttribute('aria-current', 'page');
    }
  });
})();
