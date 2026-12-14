/**
 * The landing page below its first screen: a fold's fragment, the uses held
 * one open at a time, the examples' tabs and the phone's examples key, Copy
 * on the examples and on the install fields, Bring your own what-if's field,
 * the comparison's switch on a phone and the system diagram's fold.
 *
 * Every fold is the browser's own disclosure, so each opens with scripts
 * off and every example stands one under another; this script adds what a
 * disclosure does not do alone. It sends one event, an install line's copy,
 * through the landing page's own event route (assets/landing-replay.js),
 * which holds it to the fixed contract of src/analytics/first-screen-events.ts.
 */
(function () {
  'use strict';

  var doc = document;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function all(root, selector) {
    return Array.prototype.slice.call(root.querySelectorAll(selector));
  }

  /** Writes the address's fragment without a jump. */
  function name(id) {
    if (!id || !window.history || typeof window.history.replaceState !== 'function') return;
    try { window.history.replaceState(null, '', '#' + id); } catch (error) { /* the address stays */ }
  }

  // ------------------------------------------------------- folds and fragments

  /** The fold a fragment names: the disclosure with that id, or the one holding it. */
  function foldOf(id) {
    var target = null;
    try { target = doc.getElementById(decodeURIComponent(id)); } catch (error) { return null; }
    if (!target || !target.closest('main')) return null;
    return target.tagName === 'DETAILS' ? target : target.closest('details');
  }

  /** Opens the fold a fragment names, and every fold around it, then lands it under the header with focus on its row. */
  function openFold(id, instant) {
    var fold = id ? foldOf(id) : null;
    if (!fold) return false;
    for (var outer = fold; outer; outer = outer.parentElement ? outer.parentElement.closest('details') : null) outer.open = true;
    var row = fold.querySelector(':scope > summary');
    if (row) row.focus({ preventScroll: true });
    fold.scrollIntoView({ block: 'start', behavior: instant || reduced ? 'instant' : 'smooth' });
    return true;
  }

  // Pictures, the replay and the fonts can change the height of what sits
  // above a landing after the page has loaded, which moved the examples or a
  // fold out of the window. Until the visitor scrolls, presses a key or taps,
  // or three seconds pass, each change of the page's height lands again.
  function holdLanding(land) {
    if (typeof ResizeObserver !== 'function') return;
    var kinds = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    var observer = new ResizeObserver(function () { land(); });
    var stop = function () {
      observer.disconnect();
      kinds.forEach(function (kind) { window.removeEventListener(kind, stop, true); });
    };
    observer.observe(doc.documentElement);
    kinds.forEach(function (kind) { window.addEventListener(kind, stop, { capture: true, passive: true }); });
    window.setTimeout(stop, 3000);
  }

  var startHash = window.location.hash.slice(1);
  if (startHash) {
    var example = doc.getElementById(startHash);
    if (!(example && example.getAttribute('role') === 'tabpanel')) {
      openFold(startHash, true);
      // A reload may restore an old scroll position once the page has loaded,
      // and the browser's own scroll to the fragment moves focus off the row.
      var land = function () {
        if (window.location.hash.slice(1) !== startHash) return;
        var fold = foldOf(startHash);
        if (!fold) return;
        var row = fold.querySelector(':scope > summary');
        if (row && doc.activeElement !== row && (doc.activeElement === doc.body || !doc.activeElement)) row.focus({ preventScroll: true });
        fold.scrollIntoView({ block: 'start', behavior: 'instant' });
      };
      window.addEventListener('load', function () {
        land();
        window.setTimeout(land, 50);
        holdLanding(land);
      }, { once: true });
    }
  }
  window.addEventListener('hashchange', function () {
    var id = window.location.hash.slice(1);
    if (!openExample(id)) openFold(id, false);
  });
  // A press on a link to the fragment already in the address fires no hashchange.
  doc.addEventListener('click', function (event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target && event.target.closest ? event.target.closest('a[href^="#"]') : null;
    if (!link) return;
    var id = link.getAttribute('href').slice(1);
    if (id && id === window.location.hash.slice(1) && (exampleOf(id) >= 0 || foldOf(id))) {
      event.preventDefault();
      if (!openExample(id)) openFold(id, false);
    }
  });

  // A fold opened by a press names itself in the address.
  all(doc, 'main details[id] > summary').forEach(function (row) {
    row.addEventListener('click', function () {
      var fold = row.parentElement;
      window.setTimeout(function () { if (fold.open) name(fold.id); }, 0);
    });
  });

  // ------------------------------------------------------------------- uses

  var uses = doc.querySelector('.lp-uses');
  var wide = window.matchMedia ? window.matchMedia('(min-width: 1100px)') : null;

  /** From the desktop up the open use stands beside the list: the list's box is as tall as the taller of the two. */
  function sizeUses() {
    if (!uses) return;
    if (!wide || !wide.matches) { uses.style.removeProperty('--lp-uses-h'); return; }
    var list = 0;
    all(uses, ':scope > details > summary').forEach(function (row) { list += row.offsetHeight + 1; });
    var body = uses.querySelector(':scope > details[open] > .lp-fold-body');
    var height = 0;
    if (body) {
      body.style.bottom = 'auto';
      height = body.offsetHeight;
      body.style.bottom = '';
    }
    uses.style.setProperty('--lp-uses-h', Math.max(list, height) + 'px');
  }
  if (uses) {
    var rows = all(uses, ':scope > details > summary');
    all(uses, ':scope > details').forEach(function (use) { use.addEventListener('toggle', sizeUses); });
    rows.forEach(function (row, index) {
      row.addEventListener('keydown', function (event) {
        var next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : -1;
        if (next < 0 || next >= rows.length) return;
        event.preventDefault();
        rows[next].focus();
      });
    });
    window.addEventListener('resize', sizeUses);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(sizeUses);
    sizeUses();
  }

  // ---------------------------------------------------------------- examples

  var tabRow = doc.querySelector('.lp-tabs');
  var tabs = tabRow ? all(tabRow, '[role="tab"]') : [];
  var panels = tabs.map(function (tab) { return doc.getElementById(tab.getAttribute('aria-controls')); });
  var key = doc.querySelector('.lp-tabkey');
  var list = doc.getElementById('lp-example-list');
  var options = list ? all(list, '[role="option"]') : [];
  var current = 0;
  var active = 0;

  /** Shows one example, and names it on the tab row, on the phone's key and in its list. */
  function show(index, focusTab) {
    current = index;
    tabs.forEach(function (tab, i) {
      var on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (panels[i]) panels[i].hidden = !on;
      if (options[i]) options[i].setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (key) key.textContent = tabs[index].textContent + ', ' + (index + 1) + ' of ' + tabs.length;
    if (focusTab) tabs[index].focus();
  }

  /** The place of the example a fragment names, or -1. */
  function exampleOf(id) {
    for (var i = 0; i < panels.length; i++) if (panels[i] && panels[i].id === id) return i;
    return -1;
  }

  /** The key that names an example: its tab, or on a phone, where the tabs are not drawn, the examples key. */
  function keyOf(index) {
    return tabs[index] && tabs[index].getClientRects().length ? tabs[index] : key;
  }

  /** Shows the example a fragment names and lands the examples under the header, with focus on its tab or, on a phone, on the key. */
  function openExample(id, instant) {
    var index = id ? exampleOf(id) : -1;
    if (index < 0) return false;
    show(index, false);
    var target = keyOf(index);
    if (target) target.focus({ preventScroll: true });
    var examples = doc.getElementById('cookbook');
    if (examples) examples.scrollIntoView({ block: 'start', behavior: instant || reduced ? 'instant' : 'smooth' });
    return true;
  }

  function mark() {
    options.forEach(function (option, i) { option.classList.toggle('lp-active', i === active); });
    if (list && options[active]) list.setAttribute('aria-activedescendant', options[active].id);
  }

  function closeList(focusKey) {
    if (!list || list.hidden) return;
    list.hidden = true;
    key.setAttribute('aria-expanded', 'false');
    if (focusKey) key.focus();
  }

  function choose(index) {
    show(index, false);
    if (panels[index]) name(panels[index].id);
    closeList(true);
  }

  if (tabs.length) {
    var opened = -1;
    tabs.forEach(function (tab, i) {
      if (startHash && panels[i] && panels[i].id === startHash) opened = i;
      tab.addEventListener('click', function () {
        show(i, false);
        if (panels[i]) name(panels[i].id);
      });
    });
    show(opened >= 0 ? opened : 0, false);
    if (opened >= 0) {
      // Opened at an example's address: the same landing as a later move to
      // it, without the glide. The browser's own scroll to the fragment, once
      // the page has parsed, takes focus off the key, so it lands again on load.
      openExample(startHash, true);
      var landExample = function () {
        if (window.location.hash.slice(1) !== startHash) return;
        var focused = doc.activeElement;
        if (focused && focused !== doc.body && focused !== keyOf(opened) && focused !== panels[opened]) return;
        openExample(startHash, true);
      };
      window.addEventListener('load', function () {
        landExample();
        window.setTimeout(landExample, 50);
        holdLanding(landExample);
      }, { once: true });
    }
    tabRow.addEventListener('keydown', function (event) {
      var next = -1;
      if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      if (next < 0) return;
      event.preventDefault();
      show(next, true);
      if (panels[next]) name(panels[next].id);
    });
  }

  if (key && list && options.length) {
    key.addEventListener('click', function () {
      if (!list.hidden) { closeList(true); return; }
      list.hidden = false;
      key.setAttribute('aria-expanded', 'true');
      active = current;
      mark();
      list.focus();
    });
    options.forEach(function (option, i) {
      option.addEventListener('click', function () { choose(i); });
    });
    list.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown') active = Math.min(active + 1, options.length - 1);
      else if (event.key === 'ArrowUp') active = Math.max(active - 1, 0);
      else if (event.key === 'Home') active = 0;
      else if (event.key === 'End') active = options.length - 1;
      else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(active); return; }
      else if (event.key === 'Escape') { event.preventDefault(); closeList(true); return; }
      else if (event.key === 'Tab') { closeList(false); return; }
      else return;
      event.preventDefault();
      mark();
      if (options[active]) options[active].scrollIntoView({ block: 'nearest' });
    });
    doc.addEventListener('click', function (event) {
      if (!list.hidden && !event.target.closest('.lp-tabkey-row')) closeList(false);
    });
  }

  // -------------------------------------------------------------------- Copy

  /** Copies text, then shows Copied on the key for two seconds or says in one line that the browser refused. */
  function copier(button, read, status, words, done) {
    var press = 0;
    var timer = 0;
    button.hidden = false;
    button.addEventListener('click', function () {
      var mine = ++press;
      clearTimeout(timer);
      button.textContent = 'Copy';
      button.classList.remove('lp-copied');
      status.textContent = '';
      status.classList.remove('lp-refused');
      var copied = function () {
        if (mine !== press) return;
        button.textContent = 'Copied';
        button.classList.add('lp-copied');
        status.textContent = words.copied;
        if (done) done('copied');
        timer = setTimeout(function () {
          button.textContent = 'Copy';
          button.classList.remove('lp-copied');
          status.textContent = '';
        }, 2000);
      };
      var refused = function () {
        if (mine !== press) return;
        status.textContent = words.refused;
        status.classList.add('lp-refused');
        if (done) done('refused');
      };
      var clipboard = navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== 'function') return refused();
      var write;
      try { write = clipboard.writeText(read()); } catch (error) { return refused(); }
      write.then(copied, refused);
    });
  }

  all(doc, '.lp-code').forEach(function (pane) {
    var button = pane.querySelector('.lp-code-copy');
    var body = pane.querySelector('.lp-code-body');
    var status = pane.querySelector('.lp-code-status');
    if (!button || !body || !status) return;
    copier(button, function () { return body.textContent.trim(); }, status, {
      copied: 'The code was copied.',
      refused: 'The browser did not copy the code. Select it and copy it.',
    });
  });

  all(doc, '.lp-field').forEach(function (field) {
    var button = field.querySelector('.lp-field-copy');
    var line = field.querySelector('.lp-field-line');
    var status = field.querySelector('.lp-field-status');
    if (!button || !line || !status) return;
    copier(button, function () { return line.textContent.trim(); }, status, {
      copied: 'The line was copied.',
      refused: 'The browser did not copy the line. Select it and copy it.',
    }, function (result) {
      var detail = { name: 'lp_copy', fields: { what: 'install', result: result } };
      try { doc.dispatchEvent(new CustomEvent('paracosm:landing-event', { detail: detail })); } catch (error) { /* the count is optional */ }
    });
  });

  // ------------------------------------------------- bring your own what-if

  // The form is a plain GET to /sim with tab=quickstart and the prompt, so it
  // works with scripts off: the browser holds an empty field, and maxlength
  // holds the text to 880 characters, since one character takes at most 9
  // bytes in the address (a Chinese character goes as three %XX escapes), so
  // 880 fit in 8,000 bytes, half of Node's default 16 KiB for a request's
  // headers. With scripts on, the field holds up to 4,000 characters and
  // 8,000 bytes as the form encodes them, since Quickstart reads the prompt
  // from the address with no limit of its own and writing such as Chinese or
  // Russian takes several bytes a character. Text past either limit is cut
  // where it went in, at a whole character, and a line says so. An empty field
  // says why it does not send and keeps focus, as does a what-if under the 200
  // characters the demo compiles, which says how many more it needs; a counter
  // shows near the limit, and Ctrl or Cmd and Enter sends as the key does.
  // A sent what-if goes to /sim in the address, as the form always sent it;
  // a copy of it is also kept in this browser's local storage for a day, and
  // an empty field takes the copy back when the page opens again (the back
  // key or a new visit), so a what-if that did not run (no free run left) is
  // not lost. The copy is read in this browser alone, so another browser's
  // field stays empty, and a page the browser gives back from its
  // back-forward cache after that copy's day empties the field unless the
  // visitor edited it.
  // assets/landing-replay.js counts a send from the form's submit event.
  (function () {
    var form = doc.querySelector('form.lp-own');
    var field = form && form.querySelector('textarea[name="prompt"]');
    var note = form && form.querySelector('.lp-own-note');
    var count = form && form.querySelector('.lp-own-count');
    if (!form || !field || !note || !count) return;
    var most = 4000;
    var room = 8000;
    var least = 200;
    var figure = function (n) { return n.toLocaleString('en-US'); };
    form.noValidate = true;
    field.removeAttribute('maxlength');
    // The script says how many characters a short what-if needs; the attribute holds it with scripts off.
    field.removeAttribute('minlength');

    /** The bytes the form puts in the address for this text: line breaks go as CR LF. */
    function sent(text) {
      return new URLSearchParams([['prompt', text.replace(/\r?\n/g, '\r\n')]]).toString().length - 'prompt='.length;
    }
    function fits(text) { return text.length <= most && sent(text) <= room; }
    /** The longest start of `text`, in whole characters, that fits between `before` and `after`. */
    function fitting(before, text, after) {
      var chars = Array.from(text);
      var low = 0;
      var high = chars.length;
      while (low < high) {
        var mid = Math.ceil((low + high) / 2);
        if (fits(before + chars.slice(0, mid).join('') + after)) low = mid;
        else high = mid - 1;
      }
      return chars.slice(0, low).join('');
    }
    function counted() {
      var share = Math.max(field.value.length / most, sent(field.value) / room);
      count.textContent = figure(field.value.length) + ' characters, ' + Math.min(100, Math.floor(share * 100)) + '% of what this field holds';
      count.hidden = share < 0.9;
    }
    function refuse(words) {
      note.textContent = words;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }

    var KEEP_KEY = 'paracosm:whatif-sent';
    var KEEP_MS = 24 * 60 * 60 * 1000;
    /** Keeps a sent what-if in this browser, with `at`, the time it was sent. */
    function keepSent(text, at) {
      try { window.localStorage.setItem(KEEP_KEY, JSON.stringify({ text: text, at: at })); } catch (error) { /* storage is optional */ }
    }
    /**
     * The what-if sent from this browser within the last day, with the time
     * it was sent, or null. An older copy is forgotten, unless another tab
     * has written a newer one since it was read.
     */
    function sentBefore() {
      try {
        var raw = window.localStorage.getItem(KEEP_KEY);
        var saved = JSON.parse(raw || 'null');
        var age = saved ? Date.now() - Number(saved.at) : NaN;
        if (saved && typeof saved.text === 'string' && age >= 0 && age < KEEP_MS) return { text: saved.text, at: Number(saved.at) };
        if (raw !== null && window.localStorage.getItem(KEEP_KEY) === raw) window.localStorage.removeItem(KEEP_KEY);
      } catch (error) { /* storage is optional, and a value it cannot read is no what-if */ }
      return null;
    }
    // The what-if the field holds from this browser's copy, restored or
    // sent ('' once the visitor edits it), and the time it was sent: its day
    // is counted from then, whatever another tab keeps later.
    var restored = field.value ? null : sentBefore();
    var fromCopy = restored ? restored.text : '';
    var fromCopyAt = restored ? restored.at : 0;
    if (fromCopy) field.value = fromCopy;

    // The last text that fitted: what an input changed is read against it.
    if (!fits(field.value)) field.value = fitting('', field.value, '');
    var kept = field.value;
    field.addEventListener('input', function () {
      var value = field.value;
      var cut = !fits(value);
      if (cut) {
        var leading = /[\uD800-\uDBFF]/;
        var trailing = /[\uDC00-\uDFFF]/;
        var start = 0;
        while (start < kept.length && start < value.length && kept[start] === value[start]) start++;
        if (start > 0 && leading.test(value[start - 1])) start--;
        var end = 0;
        while (end < kept.length - start && end < value.length - start && kept[kept.length - 1 - end] === value[value.length - 1 - end]) end++;
        if (end > 0 && trailing.test(value[value.length - end])) end--;
        var before = value.slice(0, start);
        var after = value.slice(value.length - end);
        var put = fits(before + after) ? fitting(before, value.slice(start, value.length - end), after) : '';
        if (!fits(before + put + after)) { before = fitting('', before + after, ''); after = ''; put = ''; }
        field.value = before + put + after;
        field.setSelectionRange(before.length + put.length, before.length + put.length);
      }
      kept = field.value;
      if (field.value !== fromCopy) fromCopy = '';
      note.textContent = cut ? 'Cut to fit. The field holds up to ' + figure(most) + ' characters, fewer for writing such as Chinese or Russian.' : '';
      field.removeAttribute('aria-invalid');
      counted();
    });
    field.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
      event.preventDefault();
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      // An older browser: the same submit event, so an empty field holds it and a send is counted once.
      else if (form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))) form.submit();
    });
    form.addEventListener('submit', function (event) {
      var length = field.value.trim().length;
      if (length >= least) {
        fromCopyAt = Date.now();
        fromCopy = field.value;
        keepSent(fromCopy, fromCopyAt);
        return;
      }
      event.preventDefault();
      refuse(length === 0 ? 'Write a what-if first' : 'Write ' + figure(least - length) + ' more characters to run this what-if.');
    });
    // A page the browser gives back from its back-forward cache runs none of
    // the above again: a stored copy past its day is forgotten, and a field
    // that still holds its copy unedited empties once that copy's own day is
    // up (counted from when it was sent, so storage that refused the copy, or
    // another tab's newer what-if, changes nothing here).
    window.addEventListener('pageshow', function (event) {
      if (!event.persisted) return;
      sentBefore();
      if (!fromCopy || field.value !== fromCopy || Date.now() - fromCopyAt < KEEP_MS) return;
      field.value = kept = fromCopy = '';
      note.textContent = '';
      field.removeAttribute('aria-invalid');
      counted();
    });
    counted();
  })();

  // ------------------------------------------------------ comparison switch

  all(doc, '.lp-compare-keys').forEach(function (group) {
    var table = group.parentElement.querySelector('.lp-compare');
    var keys = all(group, '.lp-switch');
    keys.forEach(function (button) {
      button.addEventListener('click', function () {
        keys.forEach(function (other) { other.setAttribute('aria-pressed', other === button ? 'true' : 'false'); });
        if (table) table.setAttribute('data-show', button.getAttribute('data-show'));
      });
    });
  });

  // --------------------------------------------------------- system diagram

  all(doc, '.lp-diagram-fold').forEach(function (fold) {
    var picture = fold.querySelector('.lp-diagram-img');
    var problem = fold.querySelector('.lp-diagram-problem');
    var retry = fold.querySelector('.lp-diagram-retry');
    if (!picture || !problem) return;
    var source = picture.getAttribute('src');
    var failed = function () { problem.hidden = false; picture.hidden = true; };
    picture.addEventListener('error', failed);
    picture.addEventListener('load', function () { problem.hidden = true; picture.hidden = false; });
    fold.addEventListener('toggle', function () {
      if (fold.open && picture.complete && picture.naturalWidth === 0 && picture.currentSrc) failed();
    });
    if (retry) {
      retry.addEventListener('click', function () {
        problem.hidden = true;
        picture.hidden = false;
        picture.src = source + (source.indexOf('?') === -1 ? '?' : '&') + 'again=' + String(new Date().getTime());
      });
    }
  });
})();
