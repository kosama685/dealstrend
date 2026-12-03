/* Accessibility repairs for markup produced by the theme scripts (applied now and to anything rendered later). */
(function () {
  'use strict';
  function fix() {
    var i, el, list;
    // search-as-you-type inputs use aria-expanded: that attribute needs the combobox role
    list = document.querySelectorAll('input[aria-autocomplete][aria-expanded]:not([role])'); for (i = 0; i < list.length; i++) list[i].setAttribute('role', 'combobox');
    // a hidden panel must not be reachable with the keyboard
    list = document.querySelectorAll('#chatbot, .chatbot'); for (i = 0; i < list.length; i++) { el = list[i]; var hidden = el.getAttribute('aria-hidden') === 'true'; if (hidden && !el.inert) el.inert = true; else if (!hidden && el.inert) el.inert = false; }
    // icon-only links need a name
    list = document.querySelectorAll('a.smh-tool--acc, a.smh-tool--cart, a.smh-tool--wish'); for (i = 0; i < list.length; i++) { el = list[i]; if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', el.classList.contains('smh-tool--acc') ? 'Account' : el.classList.contains('smh-tool--cart') ? 'Cart' : 'Saved items'); }
  }
  var q = false; function run() { if (q) return; q = true; (window.requestAnimationFrame || setTimeout)(function () { q = false; fix(); }); }
  run(); document.addEventListener('DOMContentLoaded', run);
  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-hidden'] });
})();

/* Interface language (machine-translated languages chosen in the country/language chooser) */
(function () { if (window.SMI18n || document.querySelector('script[src*=\"i18n.js\"]')) return; var me = document.currentScript; var s = document.createElement('script'); s.src = ((me && me.src) || '').replace(/a11y\.js.*$/, 'i18n.js'); if (!/i18n\.js$/.test(s.src)) return; s.defer = true; document.head.appendChild(s); })();

/* Search suggestions for the Pakistan and global catalogues (header search) */
(function () { if (window.SMCJSearch || document.querySelector('script[src*="search-suggest.js"]')) return; var me = document.currentScript; var s = document.createElement('script'); s.src = ((me && me.src) || '').replace(/a11y\.js.*$/, 'search-suggest.js'); if (!/search-suggest\.js$/.test(s.src)) return; s.defer = true; document.head.appendChild(s); })();


/* Voice fill: microphone button in every form field (assets/js/voice-fill.js) */
(function () { if (window.__smVoiceFill || document.querySelector('script[src*="voice-fill.js"]')) return; var me = document.currentScript; var s = document.createElement('script'); s.src = ((me && me.src) || '').replace(/a11y\.js.*$/, 'voice-fill.js'); if (!/voice-fill\.js$/.test(s.src)) return; s.defer = true; document.head.appendChild(s); })();

/* Mobile app pass stylesheet: support icon above the app bar, voice-fill, app-like phone rules (assets/theme/mobile-app.css) */
(function () { if (document.querySelector('link[href*="mobile-app.css"]')) return; var me = document.currentScript, src = ((me && me.src) || ''); if (!/a11y\.js/.test(src)) return; var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = src.replace(/js\/a11y\.js.*$/, 'theme/mobile-app.css'); document.head.appendChild(l); })();

/* Footer service links: keeps the account, referral and partner routes in the
   Company column of every page's footer without editing 26k static files. */
(function(){
  var items = [['/portal/','Customer portal'],['/login/','Sign in'],['/register/','Create account'],['/refer/','Refer & earn'],['/partner/','Partner programme'],['/resale/','Resale'],['/dropshipping/','Dropshipping'],['/track-order/','Track your order']];
  function add(){
    var navs = document.querySelectorAll('footer.smf .smf-col');
    for (var i = 0; i < navs.length; i++) {
      var nav = navs[i], h = nav.querySelector('h2'), ul = nav.querySelector('ul');
      if (!h || h.textContent.replace(/\s+/g,' ').trim() !== 'Company' || !ul) continue;
      for (var j = 0; j < items.length; j++) {
        if (Array.prototype.some.call(ul.querySelectorAll('a'), function (link) { return link.pathname === items[j][0]; })) continue;
        var li = document.createElement('li'), a = document.createElement('a');
        a.href = items[j][0]; a.textContent = items[j][1];
        li.appendChild(a); ul.appendChild(li);
      }
    }
  }
  window.smEnsureFooterServices = add;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
  else add();
})();
