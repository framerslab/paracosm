/**
 * The landing page's first screen: the install line's copy key, the landing
 * page's count events (the look switch's among them: the header,
 * assets/site-header.js, sets the look), and the replay of one saved pair run.
 *
 * The replay reads the digest the dashboard's build writes
 * (src/dashboard/src/landing/replayDigest.ts), which the server sends at
 * GET /landing-replay.json, and asks no model and no other site for anything.
 * The run on the first screen, each colony's field with its people, sources
 * and tools, is drawn by a module the same build writes
 * (src/dashboard/src/landing/homeRun.ts, at /assets/landing-run.js), which
 * shares the dashboard's Game of Life rule. This file holds what moves it:
 * the clock, Play, Previous turn and Next turn, the run line and the links
 * into the demo. Under the run it draws one table of every measure the run
 * tracks (the digest's `measures`, in the scenario's own words, the same rows
 * at every frame) and one of both leaders' HEXACO trait scores.
 *
 * Frame 0 is the colony both leaders start with, frames 1 to N are the run's
 * turns, and the last is the verdict. The replay plays once by itself when it
 * can be paused with the key fully in view, and stops at the verdict. A turn
 * holds 9 s: its sources and tools arrive in the first part and the rest is
 * for reading. The clock waits while a visitor reads a card. A frame stepped
 * to shows at once as its turn ends. Under reduced motion the replay rests on
 * the verdict until a press, its turns change in place, and nothing moves.
 * The replay's links into the demo open Watch on the frame shown.
 *
 * What the run started from stands under the run, as the digest holds it:
 * the brief in quotation marks, or the scenario file's own words. The text
 * keeps the lines the stylesheet reserves for it, cut at a word with an
 * ellipsis when it is longer; its title and the words a screen reader reads
 * hold the whole text.
 *
 * Each event follows the fixed contract of src/analytics/first-screen-events.ts
 * and goes through the site's count route as the landing page's, under the
 * visitor's answer for each purpose (assets/consent/consent.js). A copy run
 * from the package or a clone loads no consent bar, so it sends nothing.
 */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;

  // ---------------------------------------------------------------- events

  function allows(purpose) {
    try {
      var consent = window.paracosmConsent;
      return !!(consent && typeof consent.allows === 'function' && consent.allows(purpose) === true);
    } catch (error) {
      return false;
    }
  }

  /** Sends one landing event: the count, then Google Analytics, then Clarity when the event is marked. */
  function send(name, fields, record) {
    if (allows('count')) {
      try {
        window.fetch('/api/event', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          keepalive: true,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          body: JSON.stringify({ n: name, u: '/', p: fields }),
        }).catch(function () {});
      } catch (error) { /* the count is optional */ }
    }
    if (allows('measure') && typeof window.gtag === 'function') {
      try {
        var params = {};
        for (var key in fields) params[key] = fields[key];
        params.page_location = location.origin + '/';
        params.page_referrer = '';
        window.gtag('event', name, params);
      } catch (error) { /* a vendor failure leaves the page working */ }
    }
    if (record && allows('record') && typeof window.clarity === 'function') {
      try { window.clarity('event', name); } catch (error) { /* recording is optional */ }
    }
  }

  /**
   * Keeps, for this tab, the time a run key was pressed: Watch counts how long
   * the run's first turn took from it (first_turn_seen), and forgets it.
   */
  function markRunKeyPress() {
    try { window.sessionStorage.setItem('paracosm:run-key-pressed-at', String(Date.now())); } catch (error) { /* storage is optional */ }
  }
  var RUN_KEYS = { hero: true, closing: true, scenario: true };

  doc.addEventListener('click', function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a[data-lp-demo]') : null;
    if (link) send('lp_demo_open', { from: link.getAttribute('data-lp-demo'), state: 'unknown' }, true);
    if (link && RUN_KEYS[link.getAttribute('data-lp-demo')] === true) markRunKeyPress();
    // The repository, opened from Star on GitHub or from the trust line.
    var source = event.target && event.target.closest ? event.target.closest('a[data-lp-github]') : null;
    var from = source ? source.getAttribute('data-lp-github') : null;
    if (from === 'hero' || from === 'trust') send('lp_github_open', { from: from }, true);
    // One of Frame.dev's social keys in the foot, counted by its network.
    var social = event.target && event.target.closest ? event.target.closest('a[data-lp-social]') : null;
    var network = social ? social.getAttribute('data-lp-social') : null;
    if (network === 'x' || network === 'linkedin' || network === 'github' || network === 'discord') send('lp_social_open', { network: network }, true);
  });

  // Bring your own what-if (a form marked data-lp-demo) counts a send as the
  // demo's opening, with its fixed source and never the text. A send the
  // form held back (an empty field, assets/landing-sections.js) counts nothing.
  doc.addEventListener('submit', function (event) {
    var form = event.target;
    if (event.defaultPrevented || !form || !form.matches || !form.matches('form[data-lp-demo]')) return;
    send('lp_demo_open', { from: form.getAttribute('data-lp-demo'), state: 'unknown' }, true);
    markRunKeyPress();
  });

  // The header's GitHub key (assets/site-header.js) says it was pressed; the
  // landing page counts the press as its own event.
  doc.addEventListener('paracosm:github', function () {
    send('lp_github_open', { from: 'header' }, true);
  });

  // The page's other install fields (assets/landing-sections.js) count their copy as this one does.
  doc.addEventListener('paracosm:landing-event', function (event) {
    var detail = event && event.detail;
    if (!detail || detail.name !== 'lp_copy' || !detail.fields) return;
    send('lp_copy', { what: 'install', result: detail.fields.result === 'copied' ? 'copied' : 'refused' }, true);
  });

  // --------------------------------------------------------- look switch

  // The header (assets/site-header.js) sets the look; the landing page counts
  // the change as its own event.
  doc.addEventListener('paracosm:look', function (event) {
    var to = event.detail && event.detail.to;
    if (to === 'light' || to === 'dark') send('lp_look', { to: to }, false);
  });

  // -------------------------------------------------------- install line

  var installLine = doc.querySelector('.lp-install-line');
  var copyKey = doc.querySelector('.lp-copy');
  var copyStatus = doc.querySelector('.lp-copy-status');
  if (installLine && copyKey && copyStatus) {
    copyKey.hidden = false;
    var copyPress = 0;
    var copyTimer = 0;
    copyKey.addEventListener('click', function () {
      var press = ++copyPress;
      clearTimeout(copyTimer);
      copyKey.textContent = 'Copy';
      copyKey.classList.remove('lp-copied');
      copyStatus.textContent = '';
      copyStatus.classList.remove('lp-refused');
      var done = function () {
        if (press !== copyPress) return;
        copyKey.textContent = 'Copied';
        copyKey.classList.add('lp-copied');
        copyStatus.textContent = 'The line was copied.';
        send('lp_copy', { what: 'install', result: 'copied' }, true);
        copyTimer = setTimeout(function () {
          copyKey.textContent = 'Copy';
          copyKey.classList.remove('lp-copied');
          copyStatus.textContent = '';
        }, 2000);
      };
      var refused = function () {
        if (press !== copyPress) return;
        copyStatus.textContent = 'The browser did not copy the line. Select it and copy it.';
        copyStatus.classList.add('lp-refused');
        send('lp_copy', { what: 'install', result: 'refused' }, true);
        copyTimer = setTimeout(function () {
          copyStatus.textContent = '';
          copyStatus.classList.remove('lp-refused');
        }, 6000);
      };
      var clipboard = navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== 'function') return refused();
      var write;
      try { write = clipboard.writeText(installLine.textContent.trim()); } catch (error) { return refused(); }
      write.then(done, refused);
    });
  }

  // -------------------------------------------------------------- replay

  var frame = doc.getElementById('lp-replay');
  if (!frame) return;

  var stage = frame.querySelector('.lp-stage');
  var turnLine = frame.querySelector('.lp-run-turn');
  var figuresLine = frame.querySelector('.lp-replay-figures');
  var statusFigures = frame.querySelector('.lp-status-figures');
  var controls = frame.querySelector('.lp-controls');
  var playKey = frame.querySelector('.lp-play');
  var range = frame.querySelector('.lp-range');
  var ticks = frame.querySelector('.lp-ticks');
  var previousKey = frame.querySelector('.lp-prev');
  var nextKey = frame.querySelector('.lp-next');
  var spoken = frame.querySelector('.lp-said');
  var problem = frame.querySelector('.lp-replay-problem');
  var measuresBox = frame.querySelector('.lp-measures-box');
  var traitsBox = frame.querySelector('.lp-traits-box');
  var promptBox = frame.querySelector('.lp-prompt');
  var promptText = frame.querySelector('.lp-prompt-text');
  var promptCut = frame.querySelector('.lp-prompt-cut');
  var promptFull = frame.querySelector('.lp-prompt-full');
  var promptLink = frame.querySelector('.lp-prompt-link');
  var openLink = doc.querySelector('.lp-open');
  /** The module that draws the run (src/dashboard/src/landing/homeRun.ts), as the dashboard's build writes it. */
  var RUN_MODULE = '/assets/landing-run.js';

  /** The run's address in the demo as the server wrote it: the saved run when this server holds it, else the demo. */
  var runHref = (openLink && openLink.getAttribute('href')) || '/sim';
  var runHeld = /[?&]replay=/.test(runHref);

  var reducedQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = Boolean(reducedQuery && reducedQuery.matches);
  /** Reduced motion as the visitor has it now: it can be turned on or off while the replay plays. */
  function reducedNow() {
    return Boolean(reducedQuery && reducedQuery.matches);
  }
  /** The motion setting a replay event reports: the visitor's as the event is sent. */
  function motionNow() {
    return reducedNow() ? 'reduced' : 'full';
  }
  /** How long Play waits on a turn already shown whole before it goes on to the next. */
  var GO_ON_MS = 1200;
  /**
   * The HEXACO traits, each its key and its name, in the order the leaders'
   * cards list them: the module's own list (HEXACO_TRAITS), read once it loads.
   */
  var TRAITS = [];
  /** How many measures the verdict names where the colonies end furthest apart. */
  var SPLITS = 3;
  var SVG = 'http://www.w3.org/2000/svg';

  var run = null;
  var view = null;
  /** The module's words for an outcome (src/dashboard/src/components/shared/outcomeWords.ts). */
  var outcomeWords = null;
  var ranges = [];
  var promptWatched = false;
  var at = 0;
  /** How far into the frame's hold the clock is, and when it was last read. */
  var elapsed = 0;
  var clockedAt = 0;
  var clock = 0;
  var playing = false;
  /** A card is open on the run: the clock waits until it closes. */
  var held = false;
  var started = false;
  var stepped = false;

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** Words a screen reader reads and the page does not show. */
  function unseen(text) {
    return el('span', 'lp-sr', text);
  }

  function last() { return run.turns + 1; }

  /** A leader's family name, as the measures table heads its column. */
  function shortName(name) {
    var parts = String(name).trim().split(/\s+/);
    return parts[parts.length - 1] || String(name);
  }

  /** The leader's colour square, side 0 or 1. */
  function swatch(side) {
    var mark = el('span', 'lp-swatch lp-swatch-' + (side === 0 ? 'a' : 'b'));
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  }

  function money(usd) { return '$' + usd.toFixed(2); }
  function thousands(tokens) { return Math.round(tokens / 1000).toLocaleString('en-US') + 'k tokens'; }

  // ------------------------------------------------------------ measures

  function measures() {
    return Array.isArray(run.measures) ? run.measures : [];
  }

  /** A measure's value at a turn (0 is the start) for side 0 or 1; null where the run holds none. */
  function valueAt(index, turn, side) {
    var value = turn === 0
      ? (run.start.metrics || [])[index]
      : (run.frames[turn - 1].sides[side].metrics || [])[index];
    return typeof value === 'number' && isFinite(value) ? value : null;
  }

  /**
   * A plain number: whole past a hundred, one place past ten, two below; a
   * value too small for two places keeps its first figure, so a value that
   * is not zero never reads as 0.
   */
  function plain(value) {
    var size = Math.abs(value);
    var text = size >= 100 ? Math.round(value).toLocaleString('en-US') : String(Number(value.toFixed(size >= 10 ? 1 : 2)));
    return text === '0' && value !== 0 ? String(Number(value.toPrecision(1))) : text;
  }

  /** How a measure's held value reads: a percent measure, held as a fraction, in per cent. */
  function scaleOf(measure) {
    return measure.format === 'percent' ? 100 : 1;
  }

  /** The unit the table writes beside a measure's name: % for a percent measure (unless its label says it), as kW for power. */
  function unitOf(measure) {
    if (measure.format !== 'percent') return measure.unit;
    return String(measure.label).indexOf('%') === -1 ? '%' : '';
  }

  /** A measure's value with its unit, as the verdict and a screen reader read it: 7.8%, 85%. */
  function valueText(value, measure) {
    if (value === null) return '–';
    return measure.format === 'percent' ? plain(value * 100) + '%' : plain(value);
  }

  /** A measure's value in the table, its unit beside the measure's name: as precise as any other figure (7.8, 85). */
  function cellText(value, measure) {
    return value === null ? '–' : plain(value * scaleOf(measure));
  }

  /** The gap between the colonies' values, in the unit beside the measure's name: points for a percent. */
  function gapText(a, b, measure) {
    return plain(Math.abs(a - b) * scaleOf(measure));
  }

  /** The side a measure favours at these values, 0 or 1, or -1 when they are equal (the digest keeps four places). */
  function aheadOf(a, b, measure) {
    if (a === null || b === null || a === b) return -1;
    var higher = a > b ? 0 : 1;
    return measure.better === 'lower' ? 1 - higher : higher;
  }

  /** The measure's lowest and highest value over the whole run, both colonies, so its trend keeps one scale. */
  function rangeOf(index) {
    if (ranges[index]) return ranges[index];
    var low = Infinity;
    var high = -Infinity;
    for (var turn = 0; turn <= run.turns; turn++) {
      for (var side = 0; side < 2; side++) {
        var value = valueAt(index, turn, side);
        if (value === null) continue;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
    ranges[index] = low <= high ? { low: low, high: high } : { low: 0, high: 1 };
    return ranges[index];
  }

  /** Both colonies' line of one measure from turn 0 to `upTo`, across the width the whole run takes. */
  function trend(index, upTo) {
    var measure = measures()[index];
    var span = rangeOf(index);
    var box = doc.createElementNS(SVG, 'svg');
    box.setAttribute('class', 'lp-trend');
    box.setAttribute('viewBox', '0 0 60 20');
    box.setAttribute('preserveAspectRatio', 'none');
    box.setAttribute('role', 'img');
    var said = [];
    for (var side = 0; side < 2; side++) {
      var points = [];
      for (var turn = 0; turn <= upTo; turn++) {
        var value = valueAt(index, turn, side);
        if (value === null) continue;
        var x = 1 + (turn / run.turns) * 58;
        var y = 18 - ((value - span.low) / ((span.high - span.low) || 1)) * 16;
        points.push(x.toFixed(2) + ',' + y.toFixed(2));
      }
      var line = doc.createElementNS(SVG, 'polyline');
      line.setAttribute('class', 'lp-trend-' + (side === 0 ? 'a' : 'b'));
      line.setAttribute('points', points.join(' '));
      box.appendChild(line);
      said.push(run.leaders[side].name + ' ' + valueText(valueAt(index, 0, side), measure) + ' to ' + valueText(valueAt(index, upTo, side), measure));
    }
    box.setAttribute('aria-label', measure.label + ' from turn 0 to turn ' + upTo + ': ' + said.join(', '));
    return box;
  }

  /** A measure's name as a table row heads it, with its unit beside it. */
  function measureName(measure) {
    var cell = el('th', 'lp-m-name');
    cell.scope = 'row';
    cell.appendChild(doc.createTextNode(measure.label));
    if (unitOf(measure)) cell.appendChild(el('span', 'lp-m-unit', ' ' + unitOf(measure)));
    return cell;
  }

  function headCell(text, className) {
    var cell = el('th', 'lp-m-head' + (className ? ' ' + className : ''), text);
    cell.scope = 'col';
    return cell;
  }

  /**
   * The table of every measure the run tracks, one row a measure in the
   * scenario's order, the same rows at every frame: at turn 0 the value both
   * colonies start with; at a turn, and at the verdict as the run ends, each
   * colony's value, the gap between them with the colour of the colony ahead,
   * and both colonies' trend so far.
   */
  function measuresTable(index) {
    var list = measures();
    if (!list.length) return null;
    var turn = Math.min(index, run.turns);
    var table = el('table', 'lp-measures');
    table.setAttribute('data-text', 'other');
    table.appendChild(el('caption', 'lp-sr', index === 0
      ? 'What both colonies start with'
      : (index === last() ? 'What each colony ends with' : 'What each colony holds after turn ' + turn)));
    var columns = el('colgroup');
    ['name', 'a', 'b', 'gap', 'trend'].forEach(function (name) { columns.appendChild(el('col', 'lp-col-' + name)); });
    table.appendChild(columns);

    var head = el('thead');
    var headRow = el('tr');
    headRow.appendChild(headCell('Measure'));
    if (index === 0) {
      var both = headCell('Both at the start', 'lp-m-start');
      both.colSpan = 4;
      headRow.appendChild(both);
    } else {
      for (var side = 0; side < 2; side++) {
        var leaderCell = el('th', 'lp-m-head lp-m-leader');
        leaderCell.scope = 'col';
        leaderCell.appendChild(swatch(side));
        leaderCell.appendChild(el('span', 'lp-m-short', String(side + 1)));
        leaderCell.appendChild(el('span', 'lp-m-long', shortName(run.leaders[side].name)));
        leaderCell.setAttribute('aria-label', run.leaders[side].name);
        headRow.appendChild(leaderCell);
      }
      headRow.appendChild(headCell('Gap', 'lp-m-gap'));
      headRow.appendChild(headCell('Trend', 'lp-m-trend'));
    }
    head.appendChild(headRow);
    table.appendChild(head);

    var body = el('tbody');
    list.forEach(function (measure, m) {
      var row = el('tr');
      row.setAttribute('data-measure', measure.id);
      row.appendChild(measureName(measure));
      if (index === 0) {
        var start = el('td', 'lp-m-value lp-m-start', cellText(valueAt(m, 0, 0), measure));
        start.colSpan = 4;
        row.appendChild(start);
      } else {
        var a = valueAt(m, turn, 0);
        var b = valueAt(m, turn, 1);
        var ahead = aheadOf(a, b, measure);
        [a, b].forEach(function (value, side) {
          var cell = el('td', 'lp-m-value', cellText(value, measure));
          if (ahead === side) cell.setAttribute('data-ahead', '1');
          row.appendChild(cell);
        });
        var gap = el('td', 'lp-m-gap');
        if (ahead === -1) {
          gap.textContent = a === null || b === null ? '–' : 'even';
        } else {
          gap.appendChild(swatch(ahead));
          gap.appendChild(unseen(run.leaders[ahead].name + ' ahead by '));
          gap.appendChild(doc.createTextNode(gapText(a, b, measure)));
          if (measure.format === 'percent') gap.appendChild(unseen(' points'));
          else if (measure.unit) gap.appendChild(unseen(' ' + measure.unit));
        }
        row.appendChild(gap);
        var line = el('td', 'lp-m-trend');
        line.appendChild(trend(m, turn));
        row.appendChild(line);
      }
      body.appendChild(row);
    });
    table.appendChild(body);
    return table;
  }

  /**
   * Both leaders' HEXACO trait scores, one row a trait, beside the measures:
   * what each leader is, beside what came of it.
   */
  function traitsTable() {
    var table = el('table', 'lp-measures lp-traits');
    table.setAttribute('data-text', 'other');
    table.appendChild(el('caption', 'lp-sr', 'Each leader\u2019s HEXACO profile, 0 to 1'));
    var head = el('thead');
    var headRow = el('tr');
    headRow.appendChild(headCell('Trait'));
    run.leaders.forEach(function (leader, side) {
      var cell = el('th', 'lp-m-head lp-m-leader');
      cell.scope = 'col';
      cell.appendChild(swatch(side));
      cell.appendChild(el('span', '', shortName(leader.name)));
      cell.setAttribute('aria-label', leader.name);
      headRow.appendChild(cell);
    });
    head.appendChild(headRow);
    table.appendChild(head);
    var body = el('tbody');
    TRAITS.forEach(function (trait) {
      var scores = run.leaders.map(function (leader) { return leader.hexaco && leader.hexaco[trait[0]]; });
      if (typeof scores[0] !== 'number' && typeof scores[1] !== 'number') return;
      var row = el('tr');
      row.setAttribute('data-trait', trait[0]);
      var name = el('th', 'lp-m-name', trait[1]);
      name.scope = 'row';
      row.appendChild(name);
      scores.forEach(function (score) { row.appendChild(el('td', 'lp-m-value', typeof score === 'number' ? score.toFixed(2) : '\u2013')); });
      body.appendChild(row);
    });
    table.appendChild(body);
    return table;
  }

  // -------------------------------------------------------------- frames

  /** The measures where the colonies end furthest apart, by the share of the larger value the gap is, most first. */
  function splits() {
    var found = [];
    measures().forEach(function (measure, index) {
      var a = valueAt(index, run.turns, 0);
      var b = valueAt(index, run.turns, 1);
      if (a === null || b === null || aheadOf(a, b, measure) === -1) return;
      var larger = Math.max(Math.abs(a), Math.abs(b));
      found.push({ measure: measure, a: a, b: b, ahead: aheadOf(a, b, measure), share: larger ? Math.abs(a - b) / larger : 0 });
    });
    found.sort(function (x, y) { return y.share - x.share; });
    return found.slice(0, SPLITS);
  }

  /** The words for the measures where the colonies end furthest apart, as a screen reader hears them. */
  function splitWords() {
    var found = splits();
    if (!found.length) return '';
    return 'They end furthest apart on ' + found.map(function (split) {
      var unit = split.measure.unit ? ' ' + split.measure.unit : '';
      return split.measure.label + ', ' + valueText(split.a, split.measure) + unit + ' against ' + valueText(split.b, split.measure) + unit;
    }).join('; ') + '.';
  }

  /** The words a screen reader hears for a frame when a press changes it. */
  function said(index) {
    if (index === 0) return 'Turn 0. Both colonies start with the same ' + run.start.people.length + ' people.';
    if (index === last()) return ('Verdict. ' + verdictWords() + ' ' + splitWords()).trim();
    var sides = run.frames[index - 1].sides;
    var words = 'Turn ' + index + '. ';
    for (var i = 0; i < 2; i++) {
      words += run.leaders[i].name + ': ' + sides[i].decision + ' ' + outcomeWords(sides[i].outcome) + ' ';
    }
    return words.trim();
  }

  function verdictWords() {
    var verdict = run.verdict;
    var a = run.leaders[0].name;
    var b = run.leaders[1].name;
    var legacyTie = !verdict.winnerCode && verdict.winner === 'Tie' && a !== 'Tie' && b !== 'Tie';
    var words;
    if (verdict.winnerCode === 'tie' || legacyTie) {
      words = 'Verdict: Tie. ' + a + '’s colony ends with ' + verdict.population[0] +
        ' people and ' + b + '’s with ' + verdict.population[1] + '. ';
    } else {
      var firstWon = verdict.winnerCode ? verdict.winnerCode === 'A' : verdict.winner === a;
      var w = firstWon ? 0 : 1;
      var other = 1 - w;
      var winner = verdict.winnerCode ? run.leaders[w].name : verdict.winner;
      words = 'Verdict: ' + winner + '. ' + winner + '’s colony ends with ' + verdict.population[w] +
        ' people and ' + run.leaders[other].name + '’s with ' + verdict.population[other] + '. ';
    }
    words += 'Where they split: turn ' + verdict.splitTurn + '.';
    if (run.verdict.eventSplitTurn && run.verdict.eventSplitTurn !== run.verdict.splitTurn) {
      words += ' Their event directors write different crises from turn ' + run.verdict.eventSplitTurn + '.';
    }
    return words;
  }

  function statusWords(index) {
    var current = run.frames[Math.min(index, run.turns) - 1];
    var year = current ? current.year : run.start.year;
    var cost = current ? current.cost : { usd: 0, tokens: 0 };
    return (index === last() ? 'VERDICT' : 'T' + index) + ' · Y' + year + ' · ' + money(cost.usd) + ' · ' + thousands(cost.tokens);
  }

  /**
   * The run's address in the demo opened on Watch at a turn, `end` for the
   * verdict, or as written for turn 0 (Watch plays a saved run from turn 1 at
   * an address that names no turn). With `play`, Watch plays from the turn
   * named (`watchPlay=1`).
   */
  function watchHref(place, play) {
    if (!runHeld) return runHref;
    try {
      var url = new URL(runHref, location.href);
      if (place === null) url.searchParams.delete('watchTurn');
      else url.searchParams.set('watchTurn', String(place));
      if (play) url.searchParams.set('watchPlay', '1');
      return url.pathname + url.search + url.hash;
    } catch (error) {
      return runHref;
    }
  }

  /** The words the head shows for a run's input: a brief in quotation marks, a scenario's own words as they stand. */
  function promptWords(words) {
    return run.input.kind === 'brief' ? '“' + words + '”' : words;
  }

  /** The first `count` words, without the stop or comma they end on, and an ellipsis. */
  function cutAfter(words, count) {
    return words.slice(0, count).join(' ').replace(/[\s.,;:!?–—-]+$/, '') + '…';
  }

  /**
   * Fits the run's input into the lines the head reserves for it: the whole
   * text when it fits, else the most words that fit, cut at a word with an
   * ellipsis; when not even the first word fits (an unbroken address), the
   * most of its characters that fit, with an ellipsis.
   */
  function fitPrompt() {
    if (!run || !run.input || promptBox.hidden) return;
    var room = promptText.getBoundingClientRect().height;
    if (!room) return;
    var fits = function (shown) {
      promptCut.textContent = shown;
      return promptCut.getBoundingClientRect().height <= room + 0.5;
    };
    if (fits(promptWords(run.input.text))) return;
    var words = run.input.text.split(/\s+/);
    var low = 0;
    var high = words.length - 1;
    while (low < high) {
      var middle = Math.ceil((low + high) / 2);
      if (fits(promptWords(cutAfter(words, middle)))) low = middle;
      else high = middle - 1;
    }
    if (low > 0) {
      fits(promptWords(cutAfter(words, low)));
      return;
    }
    var characters = Array.from(words[0]);
    var fewest = 0;
    var most = characters.length - 1;
    while (fewest < most) {
      var count = Math.ceil((fewest + most) / 2);
      if (fits(promptWords(characters.slice(0, count).join('') + '…'))) fewest = count;
      else most = count - 1;
    }
    fits(promptWords(characters.slice(0, fewest).join('') + '…'));
  }

  function showPrompt() {
    var input = run.input;
    if (!input || (input.kind !== 'brief' && input.kind !== 'premise') || typeof input.text !== 'string' || !input.text.trim()) {
      promptBox.hidden = true;
      return;
    }
    promptText.title = input.text;
    promptFull.textContent = input.text;
    promptBox.hidden = false;
    fitPrompt();
    if (promptWatched) return;
    promptWatched = true;
    if (typeof ResizeObserver === 'function') {
      var promptWidth = promptText.getBoundingClientRect().width;
      new ResizeObserver(function () {
        var width = promptText.getBoundingClientRect().width;
        if (width === promptWidth) return;
        promptWidth = width;
        fitPrompt();
      }).observe(promptText);
    } else {
      window.addEventListener('resize', fitPrompt);
    }
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fitPrompt);
  }

  /** What the run bar says of a frame: the scenario where there is room, the turn and its year. */
  function showTurn(index) {
    var current = run.frames[Math.min(index, run.turns) - 1];
    var date = el('span', 'lp-run-date', ', ');
    date.append(el('span', 'lp-run-year', 'year '), String(current ? current.year : run.start.year));
    turnLine.replaceChildren(
      el('span', 'lp-run-scenario', run.scenario + ' · '),
      index === 0 ? 'The start' : index === last() ? 'The verdict' : 'Turn ' + index + ' of ' + run.turns,
      date);
  }

  /** Draws the moment the clock is at. A still moment is the frame as it ends. */
  function show(still) {
    view.show(at, still ? view.holdOf(at) : elapsed, still);
  }

  /** Goes to a frame: from its start when the run plays on into it, else whole. */
  function draw(index, announce, moving) {
    at = Math.max(0, Math.min(last(), index));
    var still = !moving || reducedNow() || at === last();
    elapsed = moving ? 0 : view.holdOf(at);
    show(still);
    var table = measuresTable(at);
    if (table) measuresBox.replaceChildren(table);
    var atVerdict = at === last();
    showTurn(at);
    statusFigures.textContent = statusWords(at);
    range.value = String(at);
    range.setAttribute('aria-valuetext', atVerdict ? 'Verdict' : 'Turn ' + at + ' of ' + run.turns);
    previousKey.disabled = at === 0;
    nextKey.disabled = atVerdict;
    previousKey.setAttribute('aria-label', at === 0 ? 'Previous turn, unavailable at turn 0' : 'Previous turn');
    nextKey.setAttribute('aria-label', atVerdict ? 'Next turn, unavailable at the verdict' : 'Next turn');
    var items = ticks.children;
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('lp-passed', i <= at);
      items[i].classList.toggle('lp-now', i === at);
    }
    // The links into the demo open Watch on the frame shown.
    var place = at === 0 ? null : (atVerdict ? 'end' : at);
    if (openLink) openLink.setAttribute('href', watchHref(place));
    if (promptLink) promptLink.setAttribute('href', watchHref(place));
    if (announce) spoken.textContent = said(at);
  }

  function setPlaying(on) {
    playing = on;
    frame.setAttribute('data-playing', on ? 'true' : 'false');
    window.cancelAnimationFrame(clock);
    if (on) {
      playKey.textContent = 'Pause';
      // A turn shown whole (stepped to) has been read: Play goes on to the next soon. A turn
      // paused part of the way through goes on from where it stood.
      if (elapsed >= view.holdOf(at)) elapsed = Math.max(0, view.holdOf(at) - GO_ON_MS);
      clockedAt = 0;
      clock = window.requestAnimationFrame(tick);
    } else {
      playKey.textContent = at === last() && started ? 'Play again' : 'Play';
    }
  }

  function tick(now) {
    if (!playing) return;
    // A page brought back from the background goes on from where it was.
    var since = clockedAt ? Math.min(250, now - clockedAt) : 0;
    clockedAt = now;
    if (!held) {
      var wasWhole = stage.getAttribute('data-motion') === 'still';
      elapsed += since;
      if (elapsed >= view.holdOf(at)) {
        draw(at + 1, false, true);
        if (at >= last()) {
          setPlaying(false);
          send('lp_replay', { action: 'end', motion: motionNow() }, true);
          return;
        }
      } else if (reducedNow()) {
        if (!wasWhole) show(true);
      } else if (!wasWhole) {
        show(false);
      }
    }
    clock = window.requestAnimationFrame(tick);
  }

  // Reduced motion turned on while the replay plays: the frame on screen settles at once as its turn
  // ends, and the frames after it change in place at the same pace.
  if (reducedQuery) {
    var onReducedChange = function () {
      if (reducedQuery.matches && view) show(true);
    };
    if (reducedQuery.addEventListener) reducedQuery.addEventListener('change', onReducedChange);
    else if (reducedQuery.addListener) reducedQuery.addListener(onReducedChange);
  }

  function selectFrame(to) {
    stepped = true;
    if (playing) setPlaying(false);
    draw(to, true);
    playKey.textContent = at === last() && started ? 'Play again' : 'Play';
  }

  function step(to) {
    selectFrame(to);
    send('lp_replay', { action: 'step', motion: motionNow() }, true);
  }

  function watchForPause(begin) {
    var header = doc.querySelector('.sh-bar');
    var watch = typeof IntersectionObserver === 'function' ? new IntersectionObserver(check, { threshold: 1 }) : null;
    var covers = typeof ResizeObserver === 'function' ? new ResizeObserver(check) : null;

    function stop() {
      if (watch) watch.disconnect();
      if (covers) covers.disconnect();
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      window.removeEventListener('paracosm:consent-ready', watchConsent);
    }

    function check() {
      if (started || stepped) return stop();
      var key = playKey.getBoundingClientRect();
      var top = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
      var bottom = root.clientHeight;
      var consentBar = doc.getElementById('pcc');
      if (consentBar && !consentBar.hidden) bottom = Math.min(bottom, consentBar.getBoundingClientRect().top);

      // Intersections include the areas covered by fixed and sticky bars.
      if (!key.width || !key.height || key.top < top || key.bottom > bottom || key.left < 0 || key.right > root.clientWidth) return;
      stop();
      begin();
    }

    function watchConsent() {
      var consentBar = doc.getElementById('pcc');
      if (covers && consentBar) covers.observe(consentBar);
      check();
    }

    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    window.addEventListener('paracosm:consent-ready', watchConsent);
    if (watch) watch.observe(playKey);
    if (covers && header) covers.observe(header);
    watchConsent();
  }

  function setup(digest, module) {
    run = digest;
    ranges = [];
    frame.setAttribute('data-state', 'ready');
    problem.hidden = true;
    outcomeWords = module.outcomeWords;
    view = module.mountHomeRun({
      root: frame.querySelector('.lp-run'),
      digest: run,
      words: { valueAt: valueAt, cellText: cellText, unitOf: unitOf, gapText: gapText, aheadOf: aheadOf },
      splits: splits(),
      verdict: verdictWords(),
      watchHref: runHeld ? watchHref(1, true) : null,
      onHold: function (on) { held = on; },
      onOpen: function (kind) { send('lp_run_open', { kind: kind }, true); },
      // A leader's card, the first time each leader's opens on this page.
      onLeaderCard: function (traitModel) { send('leader_card_open', { surface: 'home', trait_model: traitModel }, false); },
    });
    TRAITS = module.HEXACO_TRAITS;
    traitsBox.replaceChildren(traitsTable());
    figuresLine.textContent = run.scenario + ' · 2 leaders · ' + run.turns + ' turns · seed ' + run.seed;
    showPrompt();
    range.max = String(last());
    ticks.replaceChildren();
    for (var i = 0; i <= last(); i++) {
      var mark = el('li', '', i === 0 ? 'Start' : i === last() ? 'Verdict' : String(i));
      if (i === last()) mark.setAttribute('data-short', 'End');
      mark.style.setProperty('--at', String(i / last()));
      ticks.appendChild(mark);
    }
    controls.removeAttribute('data-off');

    playKey.addEventListener('click', function () {
      if (playing) {
        setPlaying(false);
        stage.setAttribute('data-motion', 'still');
        send('lp_replay', { action: 'pause', motion: motionNow() }, true);
        return;
      }
      var again = at === last();
      if (again) draw(0, false, true);
      else if (elapsed < view.holdOf(at) && !reducedNow()) stage.setAttribute('data-motion', 'play');
      started = true;
      setPlaying(true);
      send('lp_replay', { action: again ? 'again' : 'play', motion: motionNow() }, true);
    });
    previousKey.addEventListener('click', function () { step(at - 1); });
    nextKey.addEventListener('click', function () { step(at + 1); });
    range.addEventListener('input', function () {
      selectFrame(Number(range.value));
    });
    range.addEventListener('change', function () {
      send('lp_replay', { action: 'step', motion: motionNow() }, true);
    });

    draw(reduced ? last() : 0, false, !reduced);
    setPlaying(false);
    if (reduced) return;
    var begin = function () {
      if (started || stepped) return;
      started = true;
      setPlaying(true);
      var countStart = function () {
        send('lp_replay', { action: 'auto_start', motion: motionNow() }, true);
      };
      // The bar's script loads after this one, and on a slow network it can
      // run after the replay starts: its configuration is on the page from
      // the start, so the count waits for the bar to read the visitor's answer.
      var consent = window.paracosmConsent;
      var barOnPage = !!doc.getElementById('paracosm-consent-config');
      if (consent ? !consent.ready : barOnPage) {
        window.addEventListener('paracosm:consent-ready', countStart, { once: true });
      } else {
        countStart();
      }
    };
    watchForPause(begin);
  }

  function showProblem(kind) {
    frame.setAttribute('data-state', kind);
    controls.setAttribute('data-off', '');
    promptBox.hidden = true;
    problem.replaceChildren();
    problem.hidden = false;
    var line = el('p', 'lp-problem-line');
    var mark = el('span', 'lp-broken');
    mark.setAttribute('aria-hidden', 'true');
    line.appendChild(mark);
    var demo = el('a', 'lp-problem-link', kind === 'empty' ? 'Start a run of your own in the demo' : 'Open the demo');
    demo.href = '/sim';
    if (kind === 'empty') {
      line.appendChild(doc.createTextNode('This copy ships without the saved run. '));
      line.appendChild(demo);
      line.appendChild(doc.createTextNode('.'));
      problem.appendChild(line);
      return;
    }
    line.appendChild(doc.createTextNode(kind === 'offline' ? 'You are offline. The saved run plays when you are back.' : 'The saved run did not load.'));
    problem.appendChild(line);
    var again = el('button', 'lp-retry', 'Try again');
    again.type = 'button';
    again.addEventListener('click', function () { load(true); });
    var row = el('p', 'lp-problem-row');
    if (kind === 'offline') {
      again.hidden = true;
      window.addEventListener('online', function () { again.hidden = false; }, { once: true });
    }
    row.appendChild(again);
    row.appendChild(demo);
    problem.appendChild(row);
  }

  /** Whether a saved run holds what the module reads: one a browser kept from an earlier version may not. */
  function isWhole(digest) {
    return Array.isArray(digest.moods) && digest.frames.every(function (turn) { return Array.isArray(turn.trace); });
  }

  /** Loads the saved run and the module that draws it; `fresh` asks the server past the browser's kept copy. */
  function load(fresh) {
    frame.setAttribute('data-state', 'loading');
    // The module is asked for beside the digest; a copy that ships without the run needs neither.
    var module = import(RUN_MODULE);
    module.catch(function () {});
    window.fetch('/landing-replay.json', { credentials: 'same-origin', cache: fresh ? 'reload' : 'default' })
      .then(function (response) {
        if (response.status === 404) return 'empty';
        if (!response.ok) throw new Error('status ' + response.status);
        return response.json();
      })
      .then(function (digest) {
        if (digest === 'empty') return showProblem('empty');
        if (!digest || !digest.frames || !digest.leaders || digest.leaders.length !== 2) throw new Error('not a pair');
        if (!fresh && !isWhole(digest)) return load(true);
        return module.then(function (loaded) { setup(digest, loaded); });
      })
      .catch(function () {
        showProblem(navigator.onLine === false ? 'offline' : 'error');
      });
  }

  load(false);
})();
