/* Deals Trend — Journal hub behaviour
   Progressive enhancement only: the page renders and every guide stays linked
   without JavaScript. This adds per-section AJAX pagination ("load more"),
   instant search, and section scroll-spy. No dependencies. */
(function () {
  'use strict';

  var hub = document.querySelector('.bl-main[data-src]') || document.querySelector('[data-src]');
  if (!hub) return;

  var PER = 3;
  var src = hub.getAttribute('data-src') || '/b/posts.json';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var results = document.getElementById('bl-results');
  var resultsGrid = results && results.querySelector('[data-results-grid]');
  var resultsTitle = results && results.querySelector('[data-results-title]');
  var input = document.getElementById('bl-q');
  var form = document.getElementById('bl-search');
  var status = document.getElementById('bl-status');
  var sections = [].slice.call(hub.querySelectorAll('.bl-sec[data-sec]'));
  var chips = [].slice.call(document.querySelectorAll('.bl-rail a[href^="#"]'));

  var data = [];
  var bySec = Object.create(null);
  var shown = Object.create(null);
  var timer = null;

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function card(p) {
    var li = el('li', 'bl-card');
    var top = el('div', 'bl-card__top');
    top.appendChild(el('b', null, p.label || 'Guide'));
    top.appendChild(el('i'));
    top.appendChild(el('span', null, fmtDate(p.date)));
    li.appendChild(top);

    var h = el('h3');
    var a = el('a', null, p.title);
    a.href = '/b/' + p.slug + '.html';
    h.appendChild(a);
    li.appendChild(h);

    var foot = el('footer');
    foot.appendChild(el('span', null, 'Deals Trend editorial'));
    foot.appendChild(el('span', null, 'Read guide \u2192'));
    li.appendChild(foot);
    return li;
  }

  function sectionOf(key) {
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].getAttribute('data-sec') === key) return sections[i];
    }
    return null;
  }

  function paint(key) {
    var sec = sectionOf(key);
    if (!sec) return;
    var list = sec.querySelector('[data-grid]');
    var more = sec.querySelector('.bl-more');
    var btn = more && more.querySelector('button');
    var items = bySec[key] || [];
    var target;

    if (!shown[key]) {
      list.textContent = '';
      target = Math.min(PER, items.length);
    } else {
      target = Math.min(list.children.length + PER, items.length);
    }
    for (var i = list.children.length; i < target; i++) list.appendChild(card(items[i]));
    shown[key] = list.children.length;

    if (more) {
      more.hidden = shown[key] >= items.length;
      if (btn) {
        var rest = items.length - shown[key];
        btn.disabled = false;
        btn.setAttribute('aria-label', 'Load ' + Math.min(PER, rest) + ' more guides in ' + (sec.querySelector('h2') || {}).textContent);
        var span = btn.querySelector('span');
        if (span) span.textContent = '(' + shown[key] + ' of ' + items.length + ')';
      }
    }
    var counter = sec.querySelector('[data-sec-count]');
    if (counter) counter.textContent = items.length;
    var showAll = sec.querySelector('[data-all]');
    if (showAll) showAll.hidden = !items.length || shown[key] >= items.length;
  }

  function hydrate(json) {
    var labels = { money: 'Buying strategy', home: 'Home & kitchen', tech: 'Tech & audio', beauty: 'Beauty & care', fashion: 'Fashion', travel: 'Travel', cities: 'City guide' };
    data = json.map(function (p) {
      p.label = labels[p.sec] || 'Guide';
      return p;
    });
    data.forEach(function (p) {
      (bySec[p.sec] = bySec[p.sec] || []).push(p);
    });
    Object.keys(bySec).forEach(function (k) {
      bySec[k].sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
      shown[k] = 0;
      paint(k);
    });
    sections.forEach(function (sec) {
      var key = sec.getAttribute('data-sec');
      if (!bySec[key] || !bySec[key].length) sec.hidden = true;
    });
  }

  function filter(q) {
    var term = (q || '').trim().toLowerCase();
    if (term.length < 2) return clear();
    var hits = data.filter(function (p) {
      return (p.title + ' ' + (p.label || '') + ' ' + p.slug.replace(/-/g, ' ')).toLowerCase().indexOf(term) > -1;
    });
    sections.forEach(function (s) { s.hidden = true; });
    results.hidden = false;
    resultsGrid.textContent = '';
    hits.slice(0, 24).forEach(function (p) { resultsGrid.appendChild(card(p)); });
    if (!hits.length) {
      var box = el('div', 'bl-empty');
      box.appendChild(el('strong', null, 'No guides match \u201c' + q.trim() + '\u201d yet.'));
      box.appendChild(el('span', null, 'Try a broader term such as delivery, kitchen, earbuds or Karachi.'));
      resultsGrid.appendChild(box);
    }
    if (resultsTitle) resultsTitle.textContent = hits.length ? hits.length + ' guide' + (hits.length === 1 ? '' : 's') + ' for \u201c' + q.trim() + '\u201d' : 'No matches';
    if (status) status.textContent = hits.length + ' results';
    results.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' });
  }

  function clear() {
    if (!results) return;
    results.hidden = true;
    sections.forEach(function (s) { s.hidden = false; });
    if (status) status.textContent = '';
    if (input) input.value = '';
  }

  hub.addEventListener('click', function (e) {
    var btn = e.target.closest('.bl-more button');
    if (btn) {
      var key = btn.parentNode.getAttribute('data-more');
      paint(key);
      return;
    }
    var all = e.target.closest('[data-all]');
    if (all) {
      var key2 = all.getAttribute('data-all');
      var list2 = bySec[key2] || [];
      var guard = 0;
      while (shown[key2] < list2.length && guard++ < 80) paint(key2);
      return;
    }
    if (e.target.closest('[data-clear]')) clear();
  });

  if (form && input) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearTimeout(timer);
      filter(input.value);
    });
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (input.value.trim().length >= 2) filter(input.value); else clear();
      }, 280);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') clear();
    });
  }

  /* Scroll-spy on the topic rail */
  if ('IntersectionObserver' in window && chips.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var key = '#' + en.target.id;
        chips.forEach(function (c) {
          if (c.getAttribute('href') === key) c.setAttribute('aria-current', 'true');
          else c.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-80px 0px -62% 0px', threshold: 0 });
    sections.forEach(function (s) { io.observe(s); });
  }

  function staticOnly() {
    /* Never leave a dead control behind. */
    hub.querySelectorAll('.bl-more').forEach(function (m) { m.hidden = true; });
    hub.querySelectorAll('[data-all]').forEach(function (b) { b.hidden = true; });
  }

  function loadScriptFallback() {
    if (window.SM_POSTS && window.SM_POSTS.length) return hydrate(window.SM_POSTS);
    var s = document.createElement('script');
    s.src = '/assets/blog/posts.js';
    s.onload = function () {
      if (window.SM_POSTS && window.SM_POSTS.length) hydrate(window.SM_POSTS);
      else staticOnly();
    };
    s.onerror = staticOnly;
    document.head.appendChild(s);
  }

  /* Preferred: JSON via XHR. Fallback: the same dataset as a script, for hosts
     that do not serve .json from nested paths. */
  if (window.SM_POSTS && window.SM_POSTS.length) {
    hydrate(window.SM_POSTS);
  } else if (window.fetch) {
    fetch(src, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(hydrate)
      .catch(loadScriptFallback);
  } else {
    loadScriptFallback();
  }
})();
