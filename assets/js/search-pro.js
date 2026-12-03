/* Deals Trend — search control room for /search/.
   Adds the three things the catalogue search was missing, all client-side and private:
   1. Scope + destination: All / Pakistan stock / Global import, with the visitor's market.
   2. Voice search: the browser's own SpeechRecognition (nothing is recorded or uploaded).
   3. Photo search: a 64-bit perceptual hash of the picture is compared with an index of the
      catalogue's own product photos, so the identical supplier photo is found again even when
      it was resized, recompressed or screenshotted. No image ever leaves the browser.
   The module never invents data: prices, links and copy come from the catalogue itself. */
(function () {
  'use strict';
  if (window.SMSearchPro) return;
  var SELF = (document.currentScript && document.currentScript.src) || '';
  var ROOT = SELF.replace(/assets\/js\/search-pro\.js.*$/, '') || (location.origin + '/');
  var A = window.SMApp;
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  };
  var USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
  var MARGIN = 1.2;               /* same 20% margin the global shop shows */
  var MAX_DISTANCE = 0.05;        /* normalized signature distance: the same photo scores 0.00, another product 0.10+ */
  var indexPromise = null;
  var productMap = null;
  var mountedFor = null;
  var voice = null;
  var listening = false;
  var scope = 'all';

  /* ---------------- styles ---------------- */
  function styles() {
    if (document.getElementById('smsx-css')) return;
    var css = '' +
      '.smsx{background:#fff;border:1px solid var(--line,#e2e8e4);border-radius:16px;padding:14px 16px;margin:0 0 20px;box-shadow:0 1px 2px rgba(11,59,32,.06)}' +
      '.smsx__row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}' +
      '.smsx__row+.smsx__row{margin-top:10px}' +
      '.smsx__scope{display:inline-flex;background:var(--gray,#f4f6f8);border:1px solid var(--line,#e2e8e4);border-radius:999px;padding:3px;gap:2px;flex-wrap:wrap}' +
      '.smsx__scope button{border:0;background:transparent;color:#33413a;font:inherit;font-size:.82rem;font-weight:600;padding:7px 14px;border-radius:999px;cursor:pointer;white-space:nowrap}' +
      '.smsx__scope button small{opacity:.62;font-weight:500;margin-left:4px}' +
      '.smsx__scope button[aria-pressed="true"]{background:var(--green,#0f7a3b);color:#fff}' +
      '.smsx__scope button[aria-pressed="true"] small{opacity:.85}' +
      '.smsx__dest{margin-left:auto;border:1px solid var(--line,#e2e8e4);background:#fff;color:#1e1e1e;border-radius:999px;padding:8px 14px;font:inherit;font-size:.82rem;cursor:pointer;display:inline-flex;align-items:center;gap:7px}' +
      '.smsx__dest:hover{border-color:var(--green,#0f7a3b)}' +
      '.smsx__dest b{font-weight:700}' +
      '.smsx__q{flex:1 1 260px;display:flex;align-items:center;gap:8px;background:var(--gray,#f4f6f8);border:1px solid var(--line,#e2e8e4);border-radius:999px;padding:0 6px 0 14px;min-width:0}' +
      '.smsx__q:focus-within{border-color:var(--green,#0f7a3b);background:#fff;box-shadow:0 0 0 3px rgba(15,122,59,.12)}' +
      '.smsx__q input{flex:1;border:0;background:transparent;font:inherit;font-size:.92rem;padding:10px 0;outline:none;min-width:0;color:var(--charcoal,#1e1e1e)}' +
      '.smsx__q svg{flex:0 0 auto;color:#7b8a83}' +
      '.smsx__btn{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line,#e2e8e4);background:#fff;color:#0b3b20;border-radius:999px;padding:8px 14px;font:inherit;font-size:.82rem;font-weight:600;cursor:pointer;white-space:nowrap}' +
      '.smsx__btn:hover{border-color:var(--green,#0f7a3b);background:#f4fbf6}' +
      '.smsx__btn[aria-pressed="true"]{background:var(--green,#0f7a3b);border-color:var(--green,#0f7a3b);color:#fff}' +
      '.smsx__btn[aria-pressed="true"] .smsx__wave{animation:smsx-pulse 1s ease-in-out infinite}' +
      '.smsx__btn[hidden]{display:none}' +
      '.smsx__wave{width:8px;height:8px;border-radius:50%;background:currentColor;display:inline-block}' +
      '@keyframes smsx-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.7)}}' +
      '.smsx__status{margin:10px 0 0;font-size:.82rem;color:var(--ink,#55605b);min-height:1.2em}' +
      '.smsx__status b{color:#0b3b20}' +
      '.smsx__hint{margin:6px 0 0;font-size:.76rem;color:#7b8a83}' +
      '.smsx__matches{margin:0 0 22px}' +
      '.smsx__matches h2{font-size:1.15rem;margin:0 0 4px}' +
      '.smsx__matches .products-row,.smsx__global .products-row{margin-top:12px}' +
      '.smsx__clear{border:0;background:none;color:#0f7a3b;font:inherit;font-size:.8rem;text-decoration:underline;cursor:pointer;padding:0;margin-left:8px}' +
      '.smsx__global{margin:0 0 22px}' +
      '.smsx__global[hidden]{display:none}' +
      '.smsx__thumb{width:44px;height:44px;object-fit:cover;border-radius:8px;border:1px solid var(--line,#e2e8e4)}' +
      'html.smsx-local #gext{display:none!important}' +
      'html.smsx-global #resultGrid,html.smsx-global .load-more-wrap,html.smsx-global .filter-panel,html.smsx-global #gext{display:none!important}' +
      'html.smsx-photo #resultGrid,html.smsx-photo .load-more-wrap{display:none!important}' +
      'html.smsx-drag .smsx{outline:2px dashed var(--green,#0f7a3b);outline-offset:3px}' +
      '@media(max-width:640px){.smsx__dest{margin-left:0;width:100%;justify-content:center}.smsx__scope{width:100%;justify-content:space-between}.smsx__scope button{flex:1;padding:7px 8px}}';
    var st = document.createElement('style');
    st.id = 'smsx-css'; st.textContent = css;
    document.head.appendChild(st);
  }

  function icon(path, size) {
    return '<svg width="' + (size || 17) + '" height="' + (size || 17) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }
  var IC_SEARCH = '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>';
  var IC_MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>';
  var IC_CAM = '<path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.4"/>';
  var IC_GLOBE = '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3c2.4 3 2.4 15 0 18M12 3c-2.4 3-2.4 15 0 18"/>';

  /* ---------------- market (destination) ---------------- */
  function market() {
    return (window.SMMarket && window.SMMarket.state) ? window.SMMarket.state() : { country: 'PK', currency: 'PKR' };
  }
  function marketLabel() {
    var m = market(), cc = m.country || 'PK', name = cc;
    try {
      if (window.SMMarket && window.SMMarket.countryName) name = window.SMMarket.countryName(cc) || cc;
    } catch (e) { }
    return esc(name) + ' · ' + esc(m.currency || 'PKR');
  }
  function flagHtml() {
    var m = market(), cc = m.country || 'PK';
    try {
      if (window.SMMarket && window.SMMarket.flag) {
        var f = String(window.SMMarket.flag(cc, 32) || '');
        if (/^<img/i.test(f)) return f;
        if (f.indexOf('flagcdn.com') > -1) return '<img src="' + esc(f) + '" alt="" width="18" height="13" loading="lazy" style="border-radius:2px">';
      }
    } catch (e) { }
    return icon(IC_GLOBE, 15);
  }
  function paintMarket() {
    var b = document.getElementById('smsxDest');
    if (b) b.innerHTML = '<span aria-hidden="true">' + flagHtml() + '</span> Deliver to <b>' + marketLabel() + '</b>';
  }

  /* ---------------- scope ---------------- */
  function applyScope(next) {
    scope = next === 'local' || next === 'global' ? next : 'all';
    var html = document.documentElement;
    html.classList.toggle('smsx-local', scope !== 'all');
    html.classList.toggle('smsx-global', scope === 'global');
    var box = document.querySelector('.smsx__scope');
    if (box) Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-smsx-scope') === scope ? 'true' : 'false');
    });
    var g = document.getElementById('smsxGlobal');
    if (scope === 'global') { if (g) g.hidden = false; paintGlobal(); }
    else if (g) g.hidden = true;
  }

  /* ---------------- global (imported) results ---------------- */
  var globalToken = 0;
  function gcard(cat, r) {
    var link = '#/global/p/' + encodeURIComponent(cat) + '/' + encodeURIComponent(r[0]);
    var price = (Number(r[3]) || 0) * MARGIN;
    return '<article class="sm-card" data-cj-video="' + esc(String(r[0])) + '">' +
      '<a class="sm-card__media" href="' + link + '" tabindex="-1" aria-hidden="true"><img src="' + esc(r[5]) + '" alt="' + esc(r[2]) + '" width="480" height="480" loading="lazy" decoding="async" onerror="this.src=window.fallbackImg"></a>' +
      '<div class="sm-card__body"><h3 class="sm-card__title"><a href="' + link + '">' + esc(r[2]) + '</a></h3>' +
      '<p class="sm-card__price">' + USD.format(price) + ' <small class="sm-est">est.</small></p></div></article>';
  }
  function words(q) {
    return String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  }
  function paintGlobal() {
    var host = document.getElementById('smsxGlobal');
    if (!host) return;
    var q = (document.getElementById('smsxQ') || {}).value || '';
    var ws = words(q);
    if (!ws.length) {
      host.innerHTML = '<h2>Global import</h2><p class="smsx__status">Type what you are looking for: the global catalogue is searched by keyword, then the matching product files open.</p>';
      return;
    }
    var my = ++globalToken;
    host.innerHTML = '<h2>Global import for “' + esc(q) + '”</h2><p class="smsx__status" role="status" aria-live="polite">Searching the global catalogue…</p><div class="products-row"></div>';
    var stat = host.querySelector('.smsx__status'), grid = host.querySelector('.products-row');
    var start = function () {
      if (!window.SMCJSearch) { if (my === globalToken) setTimeout(start, 120); return; }
      window.SMCJSearch.products(ws, 48, 12).then(function (hits) {
        if (my !== globalToken) return;
        grid.innerHTML = hits.map(function (h) { return gcard(h.cat, h.r); }).join('');
        stat.innerHTML = hits.length
          ? '<b>' + hits.length + '</b> global items matched. Prices are supplier estimates in US dollars; delivery is confirmed per product before payment.'
          : 'No global item matched all those words. Try fewer words.';
      }).catch(function () {
        if (my === globalToken) stat.textContent = 'The global catalogue could not be searched just now. Try again in a moment.';
      });
    };
    start();
  }

  /* ---------------- photo search ---------------- */
  function loadIndex() {
    if (indexPromise) return indexPromise;
    indexPromise = new Promise(function (res, rej) {
      if (window.SM_IMG_INDEX) return res(window.SM_IMG_INDEX);
      var s = document.createElement('script');
      s.src = ROOT + 'assets/data/img-index.js?v=1';
      s.async = true;
      s.onload = function () { window.SM_IMG_INDEX ? res(window.SM_IMG_INDEX) : rej(new Error('index')); };
      s.onerror = function () { rej(new Error('index')); };
      document.head.appendChild(s);
    });
    return indexPromise;
  }
  var sigCache = new Map();
  /* Layout (36 exact area-averaged luminance cells) + colour (4 exact quadrant means).
     Averaging every source pixel ourselves keeps the signature identical in every browser,
     and makes a rescaled or recompressed copy score ~0.00 while another product scores 0.10+. */
  function signature(img) {
    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (Math.max(w, h) > 1400) { var sc = 1400 / Math.max(w, h); w = Math.round(w * sc); h = Math.round(h * sc); }
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, h);
    var px = x.getImageData(0, 0, w, h).data;
    var lum = new Uint8Array(36), gy, gx, Y, X, wy, wx, i;
    for (gy = 0; gy < 6; gy++) for (gx = 0; gx < 6; gx++) {
      var x0 = gx * w / 6, x1 = (gx + 1) * w / 6, y0 = gy * h / 6, y1 = (gy + 1) * h / 6, sum = 0, area = 0;
      for (Y = Math.floor(y0); Y < Math.ceil(y1); Y++) {
        wy = Math.min(y1, Y + 1) - Math.max(y0, Y); if (wy <= 0) continue;
        for (X = Math.floor(x0); X < Math.ceil(x1); X++) {
          wx = Math.min(x1, X + 1) - Math.max(x0, X); if (wx <= 0) continue;
          i = (Y * w + X) * 4;
          sum += (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) * wx * wy; area += wx * wy;
        }
      }
      lum[gy * 6 + gx] = Math.round(sum / area);
    }
    var col = new Uint8Array(12), boxes = [[0, 0, w / 2, h / 2], [w / 2, 0, w, h / 2], [0, h / 2, w / 2, h], [w / 2, h / 2, w, h]];
    for (var q = 0; q < 4; q++) {
      var bx0 = boxes[q][0], by0 = boxes[q][1], bx1 = boxes[q][2], by1 = boxes[q][3];
      var r = 0, g = 0, b = 0, n = 0;
      for (Y = Math.floor(by0); Y < Math.ceil(by1); Y++) {
        wy = Math.min(by1, Y + 1) - Math.max(by0, Y); if (wy <= 0) continue;
        for (X = Math.floor(bx0); X < Math.ceil(bx1); X++) {
          wx = Math.min(bx1, X + 1) - Math.max(bx0, X); if (wx <= 0) continue;
          i = (Y * w + X) * 4; r += px[i] * wx * wy; g += px[i + 1] * wx * wy; b += px[i + 2] * wx * wy; n += wx * wy;
        }
      }
      col[q * 3] = Math.round(r / n); col[q * 3 + 1] = Math.round(g / n); col[q * 3 + 2] = Math.round(b / n);
    }
    return { lum: lum, col: col };
  }
  function decodeSig(b64) {
    var hit = sigCache.get(b64);
    if (hit) return hit;
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var out = { lum: bytes.subarray(0, 36), col: bytes.subarray(36, 48) };
    sigCache.set(b64, out);
    return out;
  }
  /* Layout (36 luminance cells) plus colour (4 quadrant means): identical pictures score 0.00,
     a different product is normally above 0.12. */
  function distance(a, b) {
    var lum = 0, col = 0, i;
    for (i = 0; i < 36; i++) lum += Math.abs(a.lum[i] - b.lum[i]);
    for (i = 0; i < 12; i++) col += Math.abs(a.col[i] - b.col[i]);
    return lum / (36 * 255) + 0.6 * (col / (12 * 255));
  }
  function productFor(id) {
    if (!productMap && A && A.products) {
      productMap = new Map();
      A.products.forEach(function (p) { productMap.set(String(p.id), p); });
    }
    return productMap ? productMap.get(String(id)) : null;
  }
  function setStatus(html) {
    var el = document.getElementById('smsxStatus');
    if (el) el.innerHTML = html;
  }
  function runPhoto(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { setStatus('That file is not an image. Choose a JPG, PNG or WebP picture.'); return; }
    var url = URL.createObjectURL(file);
    var img = new Image();
    setStatus('Reading your picture and comparing it with the catalogue photos…');
    img.onload = function () {
      var probe;
      try { probe = signature(img); } catch (e) { setStatus('This browser could not read that picture. Try a JPG or PNG.'); URL.revokeObjectURL(url); return; }
      URL.revokeObjectURL(url);
      loadIndex().then(function (idx) {
        var best = [];
        var items = idx.items || [];
        for (var i = 0; i < items.length; i++) {
          var d = distance(probe, decodeSig(items[i][1]));
          if (d <= MAX_DISTANCE) best.push({ id: items[i][0], d: d });
        }
        best.sort(function (a, b) { return a.d - b.d; });
        var seen = {}, hits = [];
        for (var j = 0; j < best.length && hits.length < 24; j++) {
          var p = productFor(best[j].id);
          if (p && !seen[p.id]) { seen[p.id] = 1; hits.push({ p: p, d: best[j].d }); }
        }
        showMatches(hits, idx.count || 0);
      }).catch(function () {
        setStatus('The photo index could not load. Text search still works.');
      });
    };
    img.onerror = function () { URL.revokeObjectURL(url); setStatus('That picture could not be opened. Try another file.'); };
    img.src = url;
  }
  function showMatches(hits, indexed) {
    setStatus('');
    document.documentElement.classList.add('smsx-photo');
    var host = document.getElementById('smsxMatches');
    if (!host) return;
    host.innerHTML = '<h2>Photo matches' + '<button type="button" class="smsx__clear" id="smsxClearPhoto">Clear photo search</button></h2>' +
      '<p class="smsx__status">' + (hits.length
        ? '<b>' + hits.length + '</b> catalogue ' + (hits.length === 1 ? 'product uses' : 'products use') + ' this photo or a near-identical copy. Closest first.'
        : 'No product photo matched this picture. Try the product&rsquo;s own image, or search by name.') +
      (indexed ? ' <span class="smsx__hint">Compared with ' + indexed.toLocaleString() + ' indexed product photos.</span>' : '') + '</p>' +
      (hits.length ? '<div class="products-row">' + hits.map(function (h) { return A && A.productCard ? A.productCard(h.p) : ''; }).join('') + '</div>' : '');
    var clear = document.getElementById('smsxClearPhoto');
    if (clear) clear.onclick = function () {
      document.documentElement.classList.remove('smsx-photo');
      host.innerHTML = '';
      setStatus('');
    };
  }

  /* ---------------- voice search ---------------- */
  function voiceLang() {
    var m = market(), cc = m.country || 'PK';
    if (/^(SA|AE|KW|QA|BH|OM|EG|JO|IQ|MA|DZ|TN|LY)$/.test(cc)) return 'ar-SA';
    return m.lang === 'ur' ? 'ur-PK' : 'en-PK';
  }
  function radio(L) {
    var b = document.getElementById('smsxVoice');
    if (!b) return;
    b.setAttribute('aria-pressed', L ? 'true' : 'false');
    b.innerHTML = icon(IC_MIC) + (L ? 'Listening…' : 'Voice');
  }
  function startVoice(btn) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    if (listening && voice) { try { voice.stop(); } catch (e) { } return; }
    voice = new SR();
    voice.lang = voiceLang();
    voice.interimResults = true;
    voice.continuous = false;
    voice.maxAlternatives = 1;
    listening = true;
    radio(true);
    setStatus('Listening… say what you need, for example “kitchen water bottle pump”.');
    var settled = false;
    voice.onresult = function (e) {
      var text = '';
      for (var i = e.resultIndex; i < e.results.length; i++) text += e.results[i][0].transcript;
      text = text.trim();
      if (!text) return;
      var q = document.getElementById('smsxQ');
      if (q) q.value = text;
      if (e.results[e.results.length - 1].isFinal) {
        settled = true;
        setStatus('Heard <b>“' + esc(text) + '”</b> — searching.');
        search(text);
      }
    };
    voice.onerror = function (e) {
      listening = false; radio(false);
      var code = (e && e.error) || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') setStatus('Microphone access was blocked. Allow it in the browser address bar, then try again.');
      else if (code === 'no-speech') setStatus('No speech was heard. Tap Voice and speak a little closer.');
      else setStatus('Voice search is unavailable right now (' + esc(code || 'error') + '). Typing works everywhere.');
    };
    voice.onend = function () {
      listening = false; radio(false);
      if (!settled) setStatus('');
    };
    try { voice.start(); } catch (e) { listening = false; radio(false); setStatus('Voice search could not start. Try again.'); }
  }

  /* ---------------- text search sync ---------------- */
  function search(q) {
    q = String(q == null ? '' : q).trim();
    var field = document.getElementById('filterQ');
    if (field) field.value = q;
    var url = new URL(location.href);
    if (q) url.searchParams.set('q', q); else url.searchParams.delete('q');
    try { history.replaceState(history.state, '', url); } catch (e) { }
    if (window.SMSearch && window.SMSearch.refresh) window.SMSearch.refresh();
    if (scope === 'global') paintGlobal();
  }

  /* ---------------- mount ---------------- */
  function mount(qs) {
    if (window.__route !== 'search' && !/\/search\/(index\.html)?$/.test(location.pathname + '/')) return;
    var shell = document.querySelector('.listing-shell');
    if (!shell) return;
    if (mountedFor === shell) return;
    mountedFor = shell;
    styles();
    var params = new URLSearchParams(qs || location.search || '');
    var q = params.get('q') || params.get('s') || '';
    var panel = shell.querySelector('.content-panel');
    if (!panel) return;

    var strip = document.createElement('section');
    strip.className = 'smsx';
    strip.setAttribute('aria-label', 'Search options');
    strip.innerHTML =
      '<div class="smsx__row">' +
        '<div class="smsx__scope" role="group" aria-label="Search scope">' +
          '<button type="button" data-smsx-scope="all" aria-pressed="true">Everything</button>' +
          '<button type="button" data-smsx-scope="local" aria-pressed="false">Pakistan stock</button>' +
          '<button type="button" data-smsx-scope="global" aria-pressed="false">Global import</button>' +
        '</div>' +
        '<button type="button" class="smsx__dest" id="smsxDest"></button>' +
      '</div>' +
      '<div class="smsx__row">' +
        '<label class="smsx__q">' + icon(IC_SEARCH, 18) +
          '<span class="visually-hidden">Search products</span>' +
          '<input id="smsxQ" type="search" autocomplete="off" enterkeyhint="search" placeholder="Search products — try “water bottle pump”, “abaya”, “led bulb”">' +
        '</label>' +
        '<button type="button" class="smsx__btn" id="smsxVoice" aria-pressed="false" hidden>' + icon(IC_MIC) + 'Voice</button>' +
        '<button type="button" class="smsx__btn" id="smsxPhoto">' + icon(IC_CAM) + 'Photo</button>' +
        '<input type="file" id="smsxFile" accept="image/*" hidden>' +
      '</div>' +
      '<p class="smsx__status" id="smsxStatus" role="status" aria-live="polite"></p>' +
      '<p class="smsx__hint">Voice uses this browser&rsquo;s speech recognition and Photo compares your picture inside this tab — nothing is uploaded. Global prices are supplier estimates in US dollars.</p>';

    panel.insertBefore(strip, panel.firstChild);

    var matches = document.createElement('div');
    matches.className = 'smsx__matches'; matches.id = 'smsxMatches';
    panel.insertBefore(matches, panel.querySelector('.listing-tools'));

    var globalBox = document.createElement('div');
    globalBox.className = 'smsx__global'; globalBox.id = 'smsxGlobal'; globalBox.hidden = true;
    panel.insertBefore(globalBox, panel.querySelector('.listing-tools'));

    var input = document.getElementById('smsxQ');
    if (input && q) input.value = q;
    paintMarket();

    /* scope */
    Array.prototype.forEach.call(strip.querySelectorAll('[data-smsx-scope]'), function (b) {
      b.addEventListener('click', function () {
        applyScope(b.getAttribute('data-smsx-scope'));
        if (scope !== 'global' && document.documentElement.classList.contains('smsx-photo')) return;
      });
    });

    /* destination: reuse the site's own market picker */
    var dest = document.getElementById('smsxDest');
    if (dest) dest.addEventListener('click', function () {
      if (window.SMMarket && window.SMMarket.open) window.SMMarket.open();
    });
    window.addEventListener('sm:market', function () { paintMarket(); if (scope === 'global') paintGlobal(); });

    /* text */
    var timer = 0;
    if (input) {
      input.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () { search(input.value); }, 220);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(input.value); }
      });
    }

    /* voice */
    var reveal = (window.SpeechRecognition || window.webkitSpeechRecognition);
    var mic = document.getElementById('smsxVoice');
    if (mic) {
      if (reveal) { mic.hidden = false; mic.addEventListener('click', function () { startVoice(mic); }); }
      else mic.remove();
    }

    /* photo */
    var file = document.getElementById('smsxFile');
    var photo = document.getElementById('smsxPhoto');
    if (photo && file) {
      photo.addEventListener('click', function () { file.click(); });
      file.addEventListener('change', function () { runPhoto(file.files && file.files[0]); file.value = ''; });
    }
    strip.addEventListener('dragover', function (e) { e.preventDefault(); document.documentElement.classList.add('smsx-drag'); });
    strip.addEventListener('dragleave', function () { document.documentElement.classList.remove('smsx-drag'); });
    strip.addEventListener('drop', function (e) {
      e.preventDefault(); document.documentElement.classList.remove('smsx-drag');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) runPhoto(f);
    });
    document.addEventListener('paste', function (e) {
      if (!document.querySelector('.smsx')) return;
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) if (items[i].type && items[i].type.indexOf('image/') === 0) {
        var f = items[i].getAsFile(); if (f) { e.preventDefault(); runPhoto(f); return; }
      }
    });

    /* header microphone and camera buttons (present but hidden in the shell) */
    var hv = document.querySelector('[data-smh-voice]');
    var hi = document.querySelector('[data-smh-image]');
    if (hv) {
      if (reveal) { hv.hidden = false; hv.addEventListener('click', function () { if (input) input.focus(); startVoice(hv); }); }
      else hv.hidden = true;
    }
    if (hi) {
      hi.hidden = false;
      hi.addEventListener('click', function () { if (file) file.click(); });
    }

    /* deep link: /search/#photo opens the picker */
    if (location.hash === '#photo' && file) setTimeout(function () { file.click(); }, 250);
    applyScope(scope);
  }

  window.SMSearchPro = { mount: mount };
  if (window.__route === 'search') mount(new URLSearchParams(location.search).toString());
})();
