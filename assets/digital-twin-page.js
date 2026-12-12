/**
 * The digital twin API page at /digital-twin (src/server/site-pages.ts): the
 * Copy keys of its install line and its code panes, the API request key's
 * landing on "The call", the clip's Play the clip key, and the counts of its
 * presses.
 *
 * The page works with scripts off: its links open their pages and every
 * line of code can be selected. This script shows each Copy key, which
 * copies its line or its code, reads Copied with a tick for two seconds,
 * and, when the browser refuses, says so in the status line under the row
 * or in the pane and selects the text for the visitor to copy.
 *
 * It sends two events of the fixed contract of
 * src/analytics/first-screen-events.ts, as this page's own: the run key's
 * demo-open (`lp_demo_open`, `from` the key's `data-lp-demo`) and a copy
 * (`lp_copy`, `what` install or example, `result` copied or refused), each
 * through the site's count route under the visitor's answer for each
 * purpose (assets/consent/consent.js). A copy run from the package or a
 * clone loads no consent bar, so it sends nothing.
 */
(function () {
  'use strict';

  var doc = document;
  var PAGE = '/digital-twin';

  function all(root, selector) {
    return Array.prototype.slice.call(root.querySelectorAll(selector));
  }

  // ---------------------------------------------------------------- events

  function allows(purpose) {
    try {
      var consent = window.paracosmConsent;
      return !!(consent && typeof consent.allows === 'function' && consent.allows(purpose) === true);
    } catch (error) {
      return false;
    }
  }

  /** Sends one of the page's events: the count, then Google Analytics, then Clarity when the event is marked. */
  function send(name, fields, record) {
    if (allows('count')) {
      try {
        window.fetch('/api/event', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          keepalive: true,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          body: JSON.stringify({ n: name, u: PAGE, p: fields }),
        }).catch(function () {});
      } catch (error) { /* the count is optional */ }
    }
    if (allows('measure') && typeof window.gtag === 'function') {
      try {
        var params = {};
        for (var key in fields) params[key] = fields[key];
        params.page_location = location.origin + PAGE;
        params.page_referrer = '';
        window.gtag('event', name, params);
      } catch (error) { /* a vendor failure leaves the page working */ }
    }
    if (record && allows('record') && typeof window.clarity === 'function') {
      try { window.clarity('event', name); } catch (error) { /* recording is optional */ }
    }
  }

  doc.addEventListener('click', function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a[data-lp-demo]') : null;
    if (link) send('lp_demo_open', { from: link.getAttribute('data-lp-demo'), state: 'unknown' }, true);
  });

  // --------------------------------------------------------- API request

  /** Lands the view on the heading a fragment names and gives it focus, so the keyboard goes on from there. */
  function land(id) {
    var heading = id ? doc.getElementById(id) : null;
    if (!heading || !heading.matches('main h2[tabindex="-1"]')) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  all(doc, 'main a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      // A press with a modifier key, or of another button, is the browser's: a new tab or window.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var id = link.getAttribute('href').slice(1);
      if (!doc.getElementById(id)) return;
      event.preventDefault();
      if (window.history && typeof window.history.pushState === 'function') {
        try { window.history.pushState(null, '', '#' + id); } catch (error) { /* the address stays */ }
      }
      land(id);
    });
  });

  // -------------------------------------------------------------------- Copy

  /** Selects a part's text, so a visitor whose browser refused the copy can copy it themselves. */
  function selectText(part) {
    try {
      var range = doc.createRange();
      range.selectNodeContents(part);
      var selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    } catch (error) { /* the text can still be selected by hand */ }
  }

  /**
   * Shows a Copy key. A press copies the text, then shows Copied with a tick
   * for two seconds and says it in the status line; a refusal says why in
   * the status line and selects the text.
   */
  function copier(button, part, status, words, done) {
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
      // Every press is counted when its copy settles; only the latest press changes the key and its line.
      var copied = function () {
        done('copied');
        if (mine !== press) return;
        button.textContent = 'Copied';
        button.classList.add('lp-copied');
        status.textContent = words.copied;
        timer = setTimeout(function () {
          button.textContent = 'Copy';
          button.classList.remove('lp-copied');
          status.textContent = '';
        }, 2000);
      };
      var refused = function () {
        done('refused');
        if (mine !== press) return;
        status.textContent = words.refused;
        status.classList.add('lp-refused');
        selectText(part);
      };
      var clipboard = navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== 'function') return refused();
      var write;
      try { write = clipboard.writeText(part.textContent.trim()); } catch (error) { return refused(); }
      write.then(copied, refused);
    });
  }

  all(doc, '.sp-ways .lp-install').forEach(function (install) {
    var button = install.querySelector('.lp-copy');
    var line = install.querySelector('.lp-install-line');
    var status = install.querySelector('.lp-copy-status');
    if (!button || !line || !status) return;
    copier(button, line, status, {
      copied: 'The line was copied.',
      refused: 'The browser did not copy the line. Select it and copy it.',
    }, function (result) {
      send('lp_copy', { what: 'install', result: result }, true);
    });
  });

  all(doc, '.sp-call .lp-code').forEach(function (pane) {
    var button = pane.querySelector('.lp-code-copy');
    var body = pane.querySelector('.lp-code-body');
    var status = pane.querySelector('.lp-code-status');
    if (!button || !body || !status) return;
    copier(button, body, status, {
      copied: 'The code was copied.',
      refused: 'The browser did not copy the code. Select it and copy it.',
    }, function (result) {
      send('lp_copy', { what: 'example', result: result }, true);
    });
  });

  // ------------------------------------------------------------------ clip

  // The clip of the worked example: Play the clip plays it and reads Pause the
  // clip while it plays, with its pressed state; the player's own controls
  // show once it plays, and an ended clip goes back to its poster. A clip
  // that does not load leaves the poster and says so under it. No event is
  // counted for the clip.
  all(doc, 'main .sp-clip').forEach(function (figure) {
    var video = figure.querySelector('video');
    var key = figure.querySelector('.sp-clip-play');
    var error = figure.querySelector('.sp-clip-error');
    if (!video || !key || !error) return;
    var showing = function (playing) {
      key.textContent = playing ? 'Pause the clip' : 'Play the clip';
      key.setAttribute('aria-pressed', playing ? 'true' : 'false');
    };
    var failed = function () {
      error.hidden = false;
      video.removeAttribute('controls');
      showing(false);
    };
    // A source's error does not bubble: it is heard on the way down. A captions
    // track that does not load leaves the clip playable.
    video.addEventListener('error', function (event) {
      var target = event && event.target;
      if (target && target.tagName === 'TRACK') return;
      failed();
    }, true);
    video.addEventListener('play', function () { showing(true); });
    // The error line goes only once frames play: a press on a clip with no
    // source left fires play and then nothing more. A later source that plays
    // after an earlier one failed fires no new play, so frames playing also
    // bring back the controls and the key's Pause state.
    video.addEventListener('playing', function () {
      error.hidden = true;
      video.controls = true;
      showing(true);
    });
    video.addEventListener('pause', function () { showing(false); });
    video.addEventListener('ended', function () {
      video.removeAttribute('controls');
      showing(false);
      video.load();
    });
    key.hidden = false;
    key.addEventListener('click', function () {
      // A clip whose every source failed waits for a new one; a fresh load
      // tries them again, so a second press fails (or plays) again too. It
      // comes first: a failed play leaves the clip unpaused, and the load
      // pauses it, so the press plays and does not pause.
      if (video.networkState === 3) video.load();
      if (!video.paused && !video.ended) {
        video.pause();
        return;
      }
      video.controls = true;
      var started;
      try { started = video.play(); } catch (problem) { failed(); return; }
      if (started && typeof started.catch === 'function') started.catch(function (problem) {
        // A press that a later pause interrupted is not a failure.
        if (!problem || problem.name !== 'AbortError') failed();
      });
    });
  });

  // A fragment on arrival lands on its heading, after every Copy key is shown:
  // a fragment that is not a valid escape is left alone.
  if (location.hash) {
    var named = null;
    try { named = decodeURIComponent(location.hash.slice(1)); } catch (error) { named = null; }
    if (named) land(named);
  }
})();
