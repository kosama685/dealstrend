/* Deals Trend — customer bridge client.
 * One object: window.SMBridge. The static shells call only this object.
 *
 * Contract (namespace discovered once from the store's own /wp-json/ index):
 *   GET  <ns>/session | /rewards/summary | /rewards/history | /spin/config
 *   POST <ns>/spin/claim | /share/claim | /partner/apply
 *   GET  <ns>/referrals/summary | /partner/status
 *
 * Auth: WordPress cookie + X-WP-Nonce (from <ns>/session or a meta tag).
 * While the plugin is absent the index has no bridge namespace, every call rejects
 * with kind "unavailable", and the pages say so instead of hanging.
 */
(function (window, document) {
  'use strict';

  var CONFIG = window.SM_CONFIG || {};
  var ROOT = String(CONFIG.wpRoot || 'https://sastamilaga.com/wp-json').replace(/\/+$/, '');
  var CANDIDATES = ['sm-bridge/v1', 'sastamilaga/v1', 'sm/v1', 'sm-earn/v1'];
  var TIMEOUT = 12000;
  var RETRY_AFTER = 60000;

  var state = { namespace: null, nonce: null, session: null, probing: null, failedAt: 0 };

  function nonceFromDocument() {
    var m = document.querySelector('meta[name="sm-rest-nonce"]');
    return m ? m.getAttribute('content') : null;
  }
  state.nonce = nonceFromDocument();

  function BridgeError(kind, message, extra) {
    var e = new Error(message);
    e.name = 'SMBridgeError';
    e.kind = kind;
    if (extra) for (var k in extra) e[k] = extra[k];
    return e;
  }

  function url(path, query) {
    var u = ROOT + '/' + state.namespace + path;
    if (!query) return u;
    var qs = Object.keys(query)
      .filter(function (k) { return query[k] !== undefined && query[k] !== null && query[k] !== ''; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(query[k]); })
      .join('&');
    return qs ? u + '?' + qs : u;
  }

  function idempotencyKey(scope) {
    var store = 'sm_idem_' + scope;
    try {
      var kept = JSON.parse(sessionStorage.getItem(store) || 'null');
      if (kept && kept.at && Date.now() - kept.at < 6 * 60 * 60 * 1000) return kept.key;
    } catch (e) {}
    var key = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
      : 'k-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12);
    try { sessionStorage.setItem(store, JSON.stringify({ key: key, at: Date.now() })); } catch (e) {}
    return key;
  }

  function clearIdempotency(scope) {
    try { sessionStorage.removeItem('sm_idem_' + scope); } catch (e) {}
  }

  function request(method, path, opts) {
    opts = opts || {};
    var headers = { Accept: 'application/json' };
    var init = { method: method, credentials: 'include', headers: headers, cache: 'no-store' };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    if (state.nonce) headers['X-WP-Nonce'] = state.nonce;

    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, opts.timeout || TIMEOUT) : null;
    if (ctl) init.signal = ctl.signal;

    return fetch(url(path, opts.query), init).then(function (res) {
      if (timer) clearTimeout(timer);
      var type = res.headers.get('content-type') || '';
      var parse = /json/.test(type)
        ? res.json().catch(function () { return null; })
        : res.text().then(function (t) { return { message: t }; });
      return parse.then(function (data) {
        if (res.ok) return data;
        var code = (data && (data.code || data.error)) || '';
        var message = (data && (data.message || (data.error && data.error.message))) || ('Request failed (' + res.status + ')');
        if (res.status === 401 || code === 'rest_not_logged_in') throw BridgeError('unauthorized', message, { status: 401, code: code });
        if (res.status === 403) throw BridgeError('forbidden', message, { status: 403, code: code });
        if (res.status === 409) throw BridgeError('conflict', message, { status: 409, code: code });
        if (res.status === 404) throw BridgeError('unavailable', message, { status: 404, code: code });
        if (res.status === 400 || res.status === 422) throw BridgeError('invalid', message, { status: res.status, code: code, fields: data && data.data && data.data.fields });
        throw BridgeError('server', message, { status: res.status, code: code });
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'SMBridgeError') throw err;
      if (err && err.name === 'AbortError') throw BridgeError('network', 'The request timed out. Check your connection and try again.');
      throw BridgeError('network', 'Could not reach dealstrend.com.');
    });
  }

  // One index lookup decides whether the bridge is installed. The promise is shared
  // while in flight and the failure is cached, so widgets never re-probe in a burst.
  function resolve() {
    if (state.namespace) return Promise.resolve(state.namespace);
    if (state.probing) return state.probing;
    if (state.failedAt && Date.now() - state.failedAt < RETRY_AFTER) {
      return Promise.reject(BridgeError('unavailable', 'Rewards and referral services are not enabled on this store yet.'));
    }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, TIMEOUT) : null;
    state.probing = fetch(ROOT + '/', {
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: ctl ? ctl.signal : undefined
    }).then(function (res) {
      return res.json();
    }).then(function (index) {
      var names = (index && index.namespaces) || [];
      var ns = null;
      for (var i = 0; i < CANDIDATES.length && !ns; i++) {
        if (names.indexOf(CANDIDATES[i]) !== -1) ns = CANDIDATES[i];
      }
      if (!ns) throw BridgeError('unavailable', 'Rewards and referral services are not enabled on this store yet.');
      state.namespace = ns;
      state.failedAt = 0;
      return ns;
    }).catch(function (err) {
      state.failedAt = Date.now();
      if (err && err.name === 'SMBridgeError') throw err;
      throw BridgeError('unavailable', 'Could not reach the rewards service on this store.');
    }).then(function (ns) {
      if (timer) clearTimeout(timer);
      state.probing = null;
      return ns;
    }, function (err) {
      if (timer) clearTimeout(timer);
      state.probing = null;
      throw err;
    });
    return state.probing;
  }

  function call(method, path, opts) {
    return resolve().then(function () { return request(method, path, opts); });
  }

  function session() {
    if (state.session && Date.now() - state.session.at < 60000) return Promise.resolve(state.session.data);
    return resolve().then(function () { return request('GET', '/session'); }).then(function (data) {
      if (data && data.nonce) state.nonce = data.nonce;
      state.session = { data: data, at: Date.now() };
      return data;
    }).catch(function (err) {
      if (err.kind === 'unavailable') return { loggedIn: false, supported: false };
      if (err.kind === 'unauthorized' || err.kind === 'forbidden') return { loggedIn: false, supported: true };
      throw err;
    });
  }

  window.SMBridge = {
    version: '1.1.0',
    config: CONFIG,
    isResolved: function () { return !!state.namespace; },
    namespace: function () { return state.namespace; },
    session: session,
    setNonce: function (n) { state.nonce = n || null; },
    reset: function () { state.namespace = null; state.session = null; state.probing = null; state.failedAt = 0; state.nonce = nonceFromDocument(); },
    idempotencyKey: idempotencyKey,
    clearIdempotency: clearIdempotency,

    rewardsSummary: function () { return call('GET', '/rewards/summary'); },
    rewardsHistory: function (page, perPage) {
      return call('GET', '/rewards/history', { query: { page: page || 1, per_page: perPage || 20 } });
    },
    spinConfig: function () { return call('GET', '/spin/config'); },
    spinClaim: function () {
      var key = idempotencyKey('spin');
      return call('POST', '/spin/claim', { body: { idempotency_key: key } })
        .then(function (r) { clearIdempotency('spin'); return r; });
    },
    referralsSummary: function () { return call('GET', '/referrals/summary'); },
    shareClaim: function (token, extra) {
      var body = { token: token, idempotency_key: idempotencyKey('share:' + token) };
      if (extra) for (var k in extra) body[k] = extra[k];
      return call('POST', '/share/claim', { body: body })
        .then(function (r) { clearIdempotency('share:' + token); return r; });
    },
    partnerApply: function (payload) {
      var body = {};
      for (var k in payload) body[k] = payload[k];
      var scope = 'partner:' + ((payload && payload.program) || 'partner');
      body.idempotency_key = idempotencyKey(scope);
      return call('POST', '/partner/apply', { body: body }).then(function (r) { clearIdempotency(scope); return r; });
    },
    partnerStatus: function (program) {
      return call('GET', '/partner/status', { query: { program: program || '' } });
    }
  };

  window.SMPortal = {
    explain: function (el, err) {
      if (!el) return;
      var map = {
        unauthorized: 'Please sign in to continue.',
        forbidden: 'That account is not allowed to do this.',
        conflict: 'This was already claimed today.',
        unavailable: 'This service is not enabled on the store yet.',
        invalid: (err && err.message) || 'Please check the details and try again.',
        network: (err && err.message) || 'Connection problem. Try again.',
        server: 'The store had a problem saving this. Please try again.'
      };
      el.textContent = map[err && err.kind] || (err && err.message) || 'Something went wrong.';
      el.dataset.state = err && err.kind === 'unavailable' ? 'pending' : 'error';
      el.hidden = false;
    },
    clear: function (el) { if (el) { el.textContent = ''; el.hidden = true; delete el.dataset.state; } },
    busy: function (form, on) {
      if (!form) return;
      var btn = form.querySelector('[type="submit"]');
      if (btn) { btn.disabled = !!on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }
      form.classList.toggle('is-busy', !!on);
    },
    formData: function (form) {
      var out = {};
      new FormData(form).forEach(function (v, k) { if (typeof v === 'string') out[k] = v.trim(); });
      return out;
    }
  };
})(window, document);
