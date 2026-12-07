/* WAF Hub: small, safe markdown renderer.
   All text is HTML-escaped before any markup is added. Links allow http(s) only.
   Supports: # headings, **bold**, *italic*, _italic_, `code`, [links](https://...),
   bullet and numbered lists (nested by indent), pipe tables, > quotes,
   fenced code blocks, horizontal rules, paragraphs. */
(function () {
  'use strict';

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw) {
    var u = String(raw).trim();
    if (!/^https?:\/\/[^\s]+$/i.test(u)) return null;
    return u;
  }

  // Inline: escape first, then add markup to the escaped text.
  function inline(text) {
    var slots = [];
    function hold(html) { slots.push(html); return '\u0000' + (slots.length - 1) + '\u0000'; }

    var s = String(text);
    // Code spans (raw text inside is escaped, no further markup)
    s = s.replace(/`([^`]+)`/g, function (_, c) { return hold('<code>' + esc(c) + '</code>'); });
    // Links [label](url)
    s = s.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, function (m, label, url) {
      var u = safeUrl(url);
      if (!u) return hold(esc(label));
      return hold('<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + inlineMarks(esc(label)) + '</a>');
    });
    s = inlineMarks(esc(s));
    return s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return slots[+i]; });
  }

  function inlineMarks(s) {
    return s
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
      .replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(?=\S)([^*]*?\S)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/(^|[^_\w])_(?=\S)([^_]*?\S)_(?![_\w])/g, '$1<em>$2</em>');
  }

  var RE_LIST = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
  var RE_HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
  var RE_HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  var RE_FENCE = /^\s{0,3}(```|~~~)/;
  var RE_QUOTE = /^\s{0,3}>\s?(.*)$/;
  var RE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  var RE_NUM = /^[-+]?\$?\(?\d[\d,]*(\.\d+)?\)?%?$|^[-+]?\.\d+%?$|^\d+-\d+$|^\d+\/\d+$/;

  function indentOf(line) {
    var m = /^(\s*)/.exec(line.replace(/\t/g, '    '));
    return m ? m[1].length : 0;
  }
  function blank(line) { return !line || !line.trim(); }

  function splitRow(line) {
    var s = line.trim().replace(/\\\|/g, '\u0001');
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
    return s.split('|').map(function (c) { return c.replace(/\u0001/g, '|').trim(); });
  }

  function table(lines, i) {
    var head = splitRow(lines[i]);
    var aligns = splitRow(lines[i + 1]).map(function (c) {
      var l = c.charAt(0) === ':', r = c.charAt(c.length - 1) === ':';
      return r && l ? 'center' : r ? 'right' : l ? 'left' : '';
    });
    var rows = [];
    i += 2;
    while (i < lines.length && !blank(lines[i]) && lines[i].indexOf('|') !== -1) {
      rows.push(splitRow(lines[i]));
      i++;
    }
    var n = head.length;
    function cell(tag, c, k) {
      var cls = [];
      if (aligns[k]) cls.push('al-' + aligns[k]);
      if (tag === 'td' && RE_NUM.test(c.replace(/\*/g, ''))) cls.push('num');
      return '<' + tag + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' + inline(c) + '</' + tag + '>';
    }
    var h = '<div class="md-table"><table><thead><tr>';
    for (var k = 0; k < n; k++) h += cell('th', head[k] || '', k);
    h += '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr>';
      for (var k = 0; k < n; k++) h += cell('td', r[k] || '', k);
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    return { html: h, next: i };
  }

  function list(lines, i, base) {
    var first = RE_LIST.exec(lines[i]);
    var ordered = /\d/.test(first[2]);
    var startNum = ordered ? parseInt(first[2], 10) : 1;
    var items = [];
    while (i < lines.length) {
      var line = lines[i];
      if (blank(line)) {
        var j = i + 1;
        while (j < lines.length && blank(lines[j])) j++;
        var nm = j < lines.length ? RE_LIST.exec(lines[j]) : null;
        if (nm && indentOf(lines[j]) >= base) { i = j; continue; }
        if (j < lines.length && items.length && indentOf(lines[j]) > base && !nm) { i = j; continue; }
        break;
      }
      var m = RE_LIST.exec(line);
      var ind = indentOf(line);
      if (m && !RE_HR.test(line)) {
        if (ind < base) break;
        if (ind >= base + 2 && items.length) {
          var sub = list(lines, i, ind);
          items[items.length - 1].kids += sub.html;
          i = sub.next;
          continue;
        }
        if (/\d/.test(m[2]) !== ordered) break;
        items.push({ text: m[3], kids: '' });
        i++;
        continue;
      }
      // Continuation of the previous item's text
      if (items.length && ind > base && !RE_HEAD.test(line)) {
        items[items.length - 1].text += ' ' + line.trim();
        i++;
        continue;
      }
      break;
    }
    var tag = ordered ? 'ol' : 'ul';
    var h = '<' + tag + (ordered && startNum !== 1 ? ' start="' + startNum + '"' : '') + '>';
    items.forEach(function (it) { h += '<li>' + inline(it.text) + it.kids + '</li>'; });
    h += '</' + tag + '>';
    return { html: h, next: i };
  }

  function blocks(src) {
    var lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (blank(line)) { i++; continue; }

      var f = RE_FENCE.exec(line);
      if (f) {
        var code = [];
        i++;
        while (i < lines.length && lines[i].trim().indexOf(f[1]) !== 0) { code.push(lines[i]); i++; }
        i++;
        out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
        continue;
      }
      var hm = RE_HEAD.exec(line);
      if (hm) {
        var lvl = Math.min(6, Math.max(2, hm[1].length)); // h1 inside a tab reads as h2
        out.push('<h' + lvl + '>' + inline(hm[2]) + '</h' + lvl + '>');
        i++;
        continue;
      }
      if (RE_HR.test(line)) { out.push('<hr>'); i++; continue; }
      if (RE_QUOTE.test(line)) {
        var q = [];
        while (i < lines.length && RE_QUOTE.test(lines[i])) { q.push(RE_QUOTE.exec(lines[i])[1]); i++; }
        out.push('<blockquote>' + blocks(q.join('\n')) + '</blockquote>');
        continue;
      }
      if (line.indexOf('|') !== -1 && i + 1 < lines.length && RE_SEP.test(lines[i + 1]) && lines[i + 1].indexOf('|') !== -1) {
        var t = table(lines, i);
        out.push(t.html);
        i = t.next;
        continue;
      }
      if (RE_LIST.test(line)) {
        var l = list(lines, i, indentOf(line));
        out.push(l.html);
        i = l.next;
        continue;
      }
      var para = [];
      while (i < lines.length && !blank(lines[i]) && !RE_HEAD.test(lines[i]) && !RE_FENCE.test(lines[i]) &&
             !RE_QUOTE.test(lines[i]) && !RE_HR.test(lines[i]) && !RE_LIST.test(lines[i]) &&
             !(lines[i].indexOf('|') !== -1 && i + 1 < lines.length && RE_SEP.test(lines[i + 1]) && lines[i + 1].indexOf('|') !== -1)) {
        para.push(lines[i].trim());
        i++;
      }
      out.push('<p>' + inline(para.join(' ')) + '</p>');
    }
    return out.join('\n');
  }

  window.WAFmd = { render: blocks, inline: inline, esc: esc };
})();
