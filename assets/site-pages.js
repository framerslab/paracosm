/**
 * The small pages' script (src/server/site-pages.ts writes the pages; the
 * docs home is scripts/docs-home-head.mjs and the server's docs route):
 *
 * - Copy keys: a key with `data-copy` copies its words, one with
 *   `data-copy-from` copies the text of the element it names. It reads
 *   Copied in its status line; when the browser refuses, the line says so
 *   and the text is selected for the visitor to copy (`data-select` names
 *   where a key with `data-copy` shows its words).
 * - The FAQ page, whose keys the page's own lines work (FAQ_FOLDS of
 *   src/server/site-pages.ts): an address with a question's id opens its
 *   answer; the search keeps the questions whose
 *   words match, opens their answers and says how many; the group in view is
 *   marked in the column of groups, which on a phone is one row that the
 *   arrow keys move along.
 * - The docs home: its search field opens the reference's own search with
 *   the words in it.
 * - About: draws the saved run the home page plays (GET /landing-replay.json)
 *   with the home page's module (/assets/landing-run.js, built from
 *   src/dashboard/src/landing/homeRun.ts): the shared start and each leader's
 *   colony at the last turn, each field's tiles by the dashboard's own rule
 *   and every person alive as a ring.
 *
 * Every page reads whole with scripts off: the FAQ's answers stand open, the
 * address and the code can be selected, and About's words say what its
 * fields show.
 */
(function () {
  'use strict';

  var doc = document;

  function all(root, selector) {
    return Array.prototype.slice.call(root.querySelectorAll(selector));
  }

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

  all(doc, 'button[data-copy], button[data-copy-from]').forEach(function (button) {
    var from = button.getAttribute('data-copy-from');
    var part = from ? doc.getElementById(from) : null;
    /** Where the copied words stand on the page. */
    var shownAt = part || doc.getElementById(button.getAttribute('data-select') || '');
    var status = doc.getElementById(button.getAttribute('data-status') || '') ||
      (button.parentElement && button.parentElement.querySelector('[role="status"]'));
    if (from && !part) return;
    /** The install line's key says Copied itself, as on the home page: its status line is for a screen reader until a copy is refused. */
    var onKey = button.classList.contains('lp-copy');
    var rest = function () {
      if (!onKey) return;
      button.textContent = 'Copy';
      button.classList.remove('lp-copied');
    };
    var press = 0;
    var timer = 0;
    button.hidden = false;
    button.addEventListener('click', function () {
      var mine = ++press;
      clearTimeout(timer);
      rest();
      if (status) {
        status.textContent = '';
        status.classList.remove('sp-refused', 'lp-refused');
      }
      var text = part ? (part.textContent || '').replace(/\s+$/, '') : button.getAttribute('data-copy') || '';
      var copied = function () {
        if (mine !== press || !status) return;
        status.textContent = 'Copied';
        if (onKey) {
          button.textContent = 'Copied';
          button.classList.add('lp-copied');
        }
        timer = setTimeout(function () {
          status.textContent = '';
          rest();
        }, 2000);
      };
      var refused = function () {
        if (mine !== press) return;
        if (status) {
          status.textContent = 'The browser did not copy it. Select it and copy it.';
          status.classList.add(onKey ? 'lp-refused' : 'sp-refused');
        }
        if (shownAt) selectText(shownAt);
      };
      var clipboard = navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== 'function') return refused();
      var write;
      try { write = clipboard.writeText(text); } catch (error) { return refused(); }
      write.then(copied, refused);
    });
  });

  // --------------------------------------------------------------------- FAQ

  var faq = doc.querySelector('main .sp-faq');
  if (faq) {
    var items = all(faq, '.sp-qa').map(function (qa) {
      return {
        qa: qa,
        key: qa.querySelector('.sp-q > button'),
        answer: qa.querySelector('.sp-answer'),
        words: (qa.textContent || '').toLowerCase().replace(/\s+/g, ' '),
      };
    }).filter(function (item) { return item.key && item.answer; });
    var groups = all(faq, '.sp-group');
    var links = all(faq, '.sp-faq-nav a');

    var setOpen = function (item, open) {
      item.key.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) item.answer.removeAttribute('hidden');
      else item.answer.setAttribute('hidden', 'until-found');
    };
    var isOpen = function (item) { return item.key.getAttribute('aria-expanded') === 'true'; };

    // The search: every word typed must be in the question or its answer.
    var find = faq.querySelector('.sp-faq-find');
    var search = doc.getElementById('sp-faq-search');
    var count = doc.getElementById('sp-faq-count');
    /** Which answers stood open before a search, put back when it is cleared. */
    var before = null;
    /** Sets Earlier and Later by the row's width; a search changes which groups are in the row. */
    var stepState = function () {};
    var showGroups = function () {
      groups.forEach(function (group, at) {
        var shown = all(group, '.sp-qa').some(function (qa) { return !qa.hidden; });
        group.hidden = !shown;
        var link = links[at];
        if (link && link.parentElement) link.parentElement.hidden = !shown;
      });
      stepState();
    };
    var searchFor = function (value) {
      var words = value.toLowerCase().split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        items.forEach(function (item, at) {
          item.qa.hidden = false;
          if (before) setOpen(item, before[at]);
        });
        before = null;
        showGroups();
        if (count) count.textContent = '';
        return;
      }
      if (!before) before = items.map(isOpen);
      var shown = 0;
      items.forEach(function (item) {
        var match = words.every(function (word) { return item.words.indexOf(word) !== -1; });
        item.qa.hidden = !match;
        if (match) {
          shown += 1;
          setOpen(item, true);
        }
      });
      showGroups();
      if (count) {
        count.textContent = shown === 0 ? 'No question matches. Write to team@frame.dev.'
          : shown + (shown === 1 ? ' question matches' : ' questions match');
      }
    };
    if (find && search) {
      find.hidden = false;
      search.addEventListener('input', function () { searchFor(search.value); });
    }

    // An address naming a question, or anything in its answer, opens it.
    var openFromAddress = function () {
      var id = '';
      try { id = decodeURIComponent(location.hash.slice(1)); } catch (error) { return; }
      var target = id ? doc.getElementById(id) : null;
      if (!target) return;
      items.forEach(function (item) {
        if (!item.qa.contains(target)) return;
        if (item.qa.hidden && search) {
          search.value = '';
          searchFor('');
        }
        setOpen(item, true);
      });
    };
    openFromAddress();
    window.addEventListener('hashchange', openFromAddress);

    // The group in view is marked in the column of groups.
    var nav = faq.querySelector('.sp-faq-nav ul');
    var headings = links.map(function (link) { return doc.getElementById(link.getAttribute('href').slice(1)); });
    /** The group marked last, so the row moves only when the mark does. */
    var marked = -2;
    var mark = function () {
      var line = Math.max(120, window.innerHeight * 0.35);
      var current = -1;
      headings.forEach(function (heading, at) {
        if (heading && !heading.closest('[hidden]') && heading.getBoundingClientRect().top <= line) current = at;
      });
      if (current === -1) current = headings.findIndex(function (heading) { return heading && !heading.closest('[hidden]'); });
      links.forEach(function (link, at) {
        if (at === current) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
      // On a phone the row scrolls to show a newly marked group, and the page stays where it is;
      // a row moved by hand stays where it was put until the marked group changes.
      if (current === marked) return;
      marked = current;
      var shown = links[current];
      if (nav && shown && nav.scrollWidth > nav.clientWidth) {
        var left = shown.offsetLeft - nav.offsetLeft;
        if (left < nav.scrollLeft || left + shown.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = Math.max(0, left - 16);
      }
    };
    var queued = false;
    window.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () {
        queued = false;
        mark();
      });
    }, { passive: true });
    window.addEventListener('resize', mark);
    mark();

    // On a phone the row of groups scrolls sideways: Earlier and Later at its ends move it a row's width,
    // and each stands only while the row overflows, pressable while there is more that way.
    var steps = all(faq, '.sp-faq-step');
    stepState = function () {
      if (!nav) return;
      var overflows = nav.scrollWidth > nav.clientWidth + 1;
      steps.forEach(function (key) {
        key.hidden = !overflows;
        var way = Number(key.getAttribute('data-step'));
        key.disabled = way < 0 ? nav.scrollLeft <= 0 : nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 1;
      });
    };
    steps.forEach(function (key) {
      key.addEventListener('click', function () {
        if (!nav) return;
        nav.scrollBy({ left: Number(key.getAttribute('data-step')) * Math.max(120, nav.clientWidth * 0.8), behavior: 'auto' });
        stepState();
      });
    });
    if (nav) {
      nav.addEventListener('scroll', stepState, { passive: true });
      window.addEventListener('resize', stepState);
      stepState();
    }

    // On a phone the row of groups moves along with the arrow keys.
    if (nav) {
      nav.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        var shown = links.filter(function (link) { return link.parentElement && !link.parentElement.hidden; });
        var at = shown.indexOf(doc.activeElement);
        if (at === -1) return;
        var next = shown[at + (event.key === 'ArrowRight' ? 1 : -1)];
        if (!next) return;
        event.preventDefault();
        next.focus();
      });
    }
  }

  // --------------------------------------------------------------- docs home

  // The docs home's search field opens the reference's own search with its words.
  var docsSearch = doc.querySelector('.pdh-home-search');
  if (docsSearch && doc.getElementById('tsd-search-trigger')) {
    var field = docsSearch.querySelector('input[type="search"]');
    docsSearch.hidden = false;
    docsSearch.addEventListener('submit', function (event) {
      event.preventDefault();
      var trigger = doc.getElementById('tsd-search-trigger');
      var dialog = doc.getElementById('tsd-search');
      var input = doc.getElementById('tsd-search-input');
      if (!trigger || !input) return;
      trigger.click();
      if (dialog && !dialog.open && typeof dialog.showModal === 'function') dialog.showModal();
      input.value = field ? field.value : '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
  }

  // -------------------------------------------------------------------- About

  var split = doc.querySelector('main .sp-split');
  if (split) {
    var fields = all(split, '.sp-field');
    var drawn = null;
    var draw = function (run, digest) {
      fields.forEach(function (fieldEl) {
        var canvas = fieldEl.querySelector('canvas');
        var marks = fieldEl.querySelector('.sp-people');
        var which = fieldEl.getAttribute('data-field');
        if (!canvas || !marks) return;
        var w = canvas.clientWidth;
        var h = canvas.clientHeight;
        if (w === 0 || h === 0) return;
        var still = run.stillFieldOf(digest, which === 'start' ? 'start' : Number(which), w, h);
        var ratio = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        run.paintTiles(ctx, still.field, { w: w, h: h }, getComputedStyle(fieldEl).getPropertyValue('--lp-tile').trim() || '#d8ccb0');
        marks.replaceChildren.apply(marks, still.people.map(function (place) {
          var ring = doc.createElement('span');
          ring.className = 'lp-mark lp-person';
          ring.style.setProperty('--x', place.x.toFixed(1) + 'px');
          ring.style.setProperty('--y', place.y.toFixed(1) + 'px');
          return ring;
        }));
      });
      split.setAttribute('data-drawn', '');
    };
    /** The saved run; one a browser kept from before this version lacks what the module reads, and is asked for again. */
    var savedRun = function (fresh) {
      return window.fetch('/landing-replay.json', { credentials: 'same-origin', cache: fresh ? 'reload' : 'default' }).then(function (res) {
        if (!res.ok) throw new Error('no saved run');
        return res.json();
      }).then(function (digest) {
        var whole = digest && Array.isArray(digest.moods) && digest.start && Array.isArray(digest.frames);
        if (whole || fresh) return digest;
        return savedRun(true);
      });
    };
    Promise.all([import('/assets/landing-run.js'), savedRun(false)]).then(function (loaded) {
      drawn = loaded;
      draw(loaded[0], loaded[1]);
      // The tiles are painted in the look's colour, so a change of look paints them again.
      doc.addEventListener('paracosm:look', function () { draw(drawn[0], drawn[1]); });
      if (typeof ResizeObserver === 'function') {
        var size = '';
        var waiting = 0;
        new ResizeObserver(function () {
          var now = fields.map(function (fieldEl) { return fieldEl.clientWidth + 'x' + fieldEl.clientHeight; }).join(' ');
          if (now === size) return;
          size = now;
          clearTimeout(waiting);
          waiting = setTimeout(function () { draw(drawn[0], drawn[1]); }, 120);
        }).observe(split);
      }
    }).catch(function () {
      split.setAttribute('data-unavailable', '');
    });
  }
})();
