(function () {
  var html = document.documentElement;
  html.classList.add('js');
  // Where the app lives. "/app/" (same origin) unless the build was given a separate APP_URL.
  var APP = html.getAttribute('data-app') || '/app/';

  // The build does not know its domain: it writes a placeholder address and the server swaps in the real one.
  // On hosting that cannot rewrite text the placeholder is still here, so put the real address in ourselves.
  var TOKEN = 'narad' + '.invalid';
  if (/^https?:$/.test(location.protocol) && html.innerHTML.indexOf(TOKEN) !== -1) {
    var host = location.host.replace(/^www\./, ''), origin = location.origin;
    var real = function (s) { return s.split('https://' + TOKEN).join(origin).split(TOKEN).join(host); };
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), node;
    while ((node = walker.nextNode())) if (node.nodeValue.indexOf(TOKEN) !== -1) node.nodeValue = real(node.nodeValue);
    document.querySelectorAll('[href*="' + TOKEN + '"], [content*="' + TOKEN + '"]').forEach(function (el) {
      var attr = el.hasAttribute('href') ? 'href' : 'content';
      el.setAttribute(attr, real(el.getAttribute(attr)));
    });
  }

  window.setLang = function (l) {
    html.lang = l;
    document.querySelectorAll('[data-lang-btn]').forEach(function (b) { b.textContent = l === 'hi' ? 'English' : 'हिंदी'; });
    document.querySelectorAll('input[data-ph-hi]').forEach(function (inp) { // placeholders cannot be toggled with CSS
      if (!inp.getAttribute('data-ph-en')) inp.setAttribute('data-ph-en', inp.placeholder);
      inp.placeholder = inp.getAttribute(l === 'hi' ? 'data-ph-hi' : 'data-ph-en');
    });
    try { localStorage.setItem('narad:lang', l); } catch (e) {}
  };
  window.toggleLang = function () { setLang(html.lang === 'hi' ? 'en' : 'hi'); };
  setLang(html.lang === 'hi' ? 'hi' : 'en');

  window.toggleTheme = function () {
    var next = html.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    if (next === 'light') html.setAttribute('data-theme', 'light'); else html.removeAttribute('data-theme');
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', next === 'light' ? '#FFFFFF' : '#000000');
    try { localStorage.setItem('narad:theme', next); } catch (e) {}
  };
  if (html.getAttribute('data-theme') === 'light') { var tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.setAttribute('content', '#FFFFFF'); }

  // the menu on small screens
  var menuBtn = document.querySelector('.menu-btn');
  var setMenu = function (open) {
    html.classList.toggle('menu-open', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
  };
  window.toggleMenu = function () { setMenu(!html.classList.contains('menu-open')); };
  document.querySelectorAll('.menu a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
  addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  addEventListener('resize', function () { if (innerWidth > 980) setMenu(false); });

  // "Have a code?" → open the app with the code in the URL fragment (fragments are never sent to a server).
  document.querySelectorAll('form[data-receive]').forEach(function (f) {
    var input = f.querySelector('input');
    input.addEventListener('input', function () { input.value = input.value.replace(/\D/g, '').slice(0, 6); });
    f.addEventListener('submit', function (e) { e.preventDefault(); if (input.value.length === 6) location.href = APP + '#code=' + input.value; else input.focus(); });
  });

  // a hairline under the header once the page moves; on phones, the two actions dock at the bottom
  var dock = document.querySelector('[data-dock]'), closing = false;
  var onScroll = function () {
    var y = window.scrollY || 0;
    html.classList.toggle('scrolled', y > 6);
    if (dock) dock.classList.toggle('on', y > 460 && !closing);
  };
  addEventListener('scroll', onScroll, { passive: true });
  if (dock && 'IntersectionObserver' in window) {
    var inView = [];
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { var at = inView.indexOf(en.target); if (en.isIntersecting && at < 0) inView.push(en.target); if (!en.isIntersecting && at >= 0) inView.splice(at, 1); });
      closing = inView.length > 0;
      onScroll();
    }, { rootMargin: '0px 0px -80px 0px' });
    document.querySelectorAll('.slab, .site-footer, .hero-actions, .article .actions, .recv').forEach(function (el) { io.observe(el); });
  }
  onScroll();

  // play a small animation the first time its block is on screen
  var seen = document.querySelectorAll('[data-seen]');
  if (seen.length) {
    if ('IntersectionObserver' in window) {
      var once = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('seen'); once.unobserve(en.target); } });
      }, { threshold: 0.6 });
      seen.forEach(function (el) { once.observe(el); });
    } else seen.forEach(function (el) { el.classList.add('seen'); });
  }

  // comparison on a phone: one rival at a time, next to Narad
  var pick = document.querySelector('[data-vs-pick]'), table = document.querySelector('table[data-vs]');
  if (pick && table) pick.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-col]') : null;
    if (!b) return;
    table.setAttribute('data-vs', b.getAttribute('data-col'));
    pick.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
  });
})();
