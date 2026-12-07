/* WAF connect page: the OAuth approval step for ChatGPT plugins and Claude connectors.
   The coAIch server sends the coach here with a sealed request in the URL hash (#req=...&app=...).
   The coach enters their pass key; the server checks it and returns where to send the browser next. */
(function () {
  'use strict';
  var API = (window.WAF && window.WAF.api) || '';
  try { var th = localStorage.getItem('waf_theme'); if (th) document.documentElement.setAttribute('data-theme', th); } catch (e) { /* ignore */ }
  var h = new URLSearchParams(location.hash.slice(1));
  var req = h.get('req') || '', app = (h.get('app') || '').slice(0, 80);
  var form = document.getElementById('connect-form'), input = document.getElementById('key-input');
  var msg = document.getElementById('connect-msg'), btn = document.getElementById('connect-btn');

  if (app) document.getElementById('c-lede').textContent = 'Enter your pass key to connect coAIch to ' + app + '. It can then use coAIch\'s college database and save reports to your Hub.';
  if (!req) { msg.textContent = 'This page opens from your AI app when you connect WAF. Start again from there.'; btn.disabled = true; }
  try { var saved = localStorage.getItem('waf_key'); if (saved) input.value = saved; } catch (e) { /* ignore */ }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var key = input.value.trim();
    if (!/^waf_[0-9a-z]{26}$/i.test(key)) { msg.textContent = 'Pass keys start with waf_ and have 26 more letters and numbers.'; input.focus(); return; }
    btn.disabled = true; msg.textContent = 'Checking your pass…';
    fetch(API + '/oauth/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ req: req, pass_key: key }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok || !x.j.redirect) { msg.textContent = x.j.error || 'Could not connect. Try again.'; btn.disabled = false; return; }
        try { localStorage.setItem('waf_key', key); } catch (e) { /* ignore */ }
        msg.textContent = 'Connected. Taking you back…';
        location.replace(x.j.redirect);
      })
      .catch(function () { msg.textContent = 'Could not reach WAF. Check your connection and try again.'; btn.disabled = false; });
  });

  var toggle = document.getElementById('lost-toggle'), lost = document.getElementById('lost-form');
  toggle.addEventListener('click', function () { var open = lost.hidden; lost.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); if (open) document.getElementById('email-input').focus(); });
  document.getElementById('email-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var em = document.getElementById('email-input').value.trim(), out = document.getElementById('email-msg');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { out.textContent = 'Enter the email you bought the pass with.'; return; }
    fetch(API + '/key-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em }) })
      .then(function () { out.textContent = 'If that email has a pass, the key is on its way. Check spam too.'; })
      .catch(function () { out.textContent = 'Could not send right now. Try again in a minute.'; });
  });
})();
