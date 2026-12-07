/* Unsubscribe from coach outreach. Opening the page changes nothing (school mail scanners open every link);
   the button sends the POST that takes the coach off the list. */
(function () {
  'use strict';
  var API = (window.WAF && window.WAF.api) || '';
  var t = (new URLSearchParams(location.search).get('t') || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
  var form = document.getElementById('u-form'), btn = document.getElementById('u-btn'), msg = document.getElementById('u-msg');
  var h = document.getElementById('u-h'), lede = document.getElementById('u-lede');
  if (!t) { h.textContent = 'Link not recognized'; lede.textContent = 'Reply to any of our emails with "stop" and we\'ll remove you.'; form.hidden = true; return; }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    btn.disabled = true; msg.textContent = 'Working...';
    fetch(API + '/outreach/stop?t=' + encodeURIComponent(t), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'confirm=1' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        form.hidden = true; msg.textContent = '';
        if (j && j.ok) { h.textContent = "You're unsubscribed"; lede.textContent = "You won't get any more emails from WAF Basketball Analytics."; }
        else { h.textContent = 'Link not recognized'; lede.textContent = 'Reply to any of our emails with "stop" and we\'ll remove you.'; }
      })
      .catch(function () { btn.disabled = false; msg.textContent = 'Something went wrong. Try again, or reply "stop" to any of our emails.'; });
  });
})();
