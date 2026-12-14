/**
 * The landing page's first screen: the install line's copy key, the landing
 * page's count events (the look switch's among them: the header,
 * assets/site-header.js, sets the look), and the replay of one saved pair run.
 *
 * The replay draws both timelines of the run from the digest the dashboard's
 * build writes (src/dashboard/src/landing/replayDigest.ts), which the server
 * sends at GET /landing-replay.json. It asks no model and no other site for
 * anything. Every frame pairs what happened with one table of every measure
 * the run tracks (the digest's `measures`, in the scenario's own words), the
 * same rows at every frame. Frame 0 is turn 0: the two leaders and their
 * HEXACO profiles, the people both colonies start with, and the value of each
 * measure both start with. Frames 1 to N are the run's turns: each leader's
 * colony side by side with the turn's event and the leader's decision, each
 * cut to two lines, its outcome, how many tools the departments forged and
 * the colony's people; the table gives both colonies' values, the gap with
 * the colour of the colony ahead, and both colonies' trend so far. The last
 * frame is the verdict: the winner, the measures where the colonies end
 * furthest apart with both values, each colony's people and, when this server
 * holds the run, a link to the whole run on Watch. Every frame takes the
 * tallest frame's height at the current width, its table taking the
 * difference across its rows, so no frame leaves an empty band and nothing
 * under the panel moves. It plays once by itself when it can be paused with
 * the key fully in view and stops at the verdict. Played, each frame holds
 * 6 s, Watch's pace at 1x, and comes in as Watch's turns do: crises slide in,
 * people born, dead or moved since the turn before show the change, gap marks
 * and trend lines draw in, and figures count from the turn before's values;
 * a frame stepped to shows at once. Under reduced motion it rests on the
 * verdict until a press, and nothing moves. The replay's links into the demo open
 * Watch on the frame shown.
 *
 * The replay's head says what the run started from, as the digest holds it:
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

  var replayHead = frame.querySelector('.lp-replay-head');
  var turnPanel = frame.querySelector('.lp-turn-panel');
  var stage = frame.querySelector('.lp-stage');
  var figuresLine = frame.querySelector('.lp-replay-figures');
  var statusFigures = frame.querySelector('.lp-status-figures');
  var controls = frame.querySelector('.lp-controls');
  var playKey = frame.querySelector('.lp-play');
  var range = frame.querySelector('.lp-range');
  var ticks = frame.querySelector('.lp-ticks');
  var previousKey = frame.querySelector('.lp-prev');
  var nextKey = frame.querySelector('.lp-next');
  var spoken = frame.querySelector('.lp-sr');
  var problem = frame.querySelector('.lp-replay-problem');
  var promptBox = frame.querySelector('.lp-prompt');
  var promptText = frame.querySelector('.lp-prompt-text');
  var promptCut = frame.querySelector('.lp-prompt-cut');
  var promptFull = frame.querySelector('.lp-prompt-full');
  var promptLink = frame.querySelector('.lp-prompt-link');
  var openLink = doc.querySelector('.lp-open');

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
  /**
   * How long a frame holds while the replay plays: 6 s, as Watch holds a turn
   * at 1x (TURN_STEP_MS in src/dashboard/src/hooks/useRunPlayhead.ts), long
   * enough to read a turn's crises and figures after they have moved in.
   */
  var FRAME_MS = 6000;
  /** How long a figure takes to count from the turn before's value to this turn's: well inside a frame. */
  var COUNT_MS = 900;
  var OUTCOMES = {
    risky_success: 'RISKY WIN',
    risky_failure: 'RISKY LOSS',
    conservative_success: 'SAFE WIN',
    conservative_failure: 'SAFE LOSS',
  };
  /** The HEXACO traits in the order the dashboard lists them. */
  var TRAITS = [
    ['honestyHumility', 'Honesty-Humility'],
    ['emotionality', 'Emotionality'],
    ['extraversion', 'Extraversion'],
    ['agreeableness', 'Agreeableness'],
    ['conscientiousness', 'Conscientiousness'],
    ['openness', 'Openness'],
  ];
  /** How many measures the verdict names where the colonies end furthest apart. */
  var SPLITS = 3;
  var SVG = 'http://www.w3.org/2000/svg';

  var run = null;
  var toolLists = 0;
  var turnContents = [];
  var ranges = [];
  var layoutReserved = false;
  var promptWatched = false;
  var at = 0;
  var timer = 0;
  var playing = false;
  var started = false;
  var stepped = false;
  /** The count of the frame on screen, so a frame drawn after it stops it. */
  var counting = 0;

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

  /** A department's mark in the grid: its first three letters, as the dashboard abbreviates them. */
  function departmentMark(name) {
    return String(name).slice(0, 3).toUpperCase();
  }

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

  /**
   * The grid of one colony: one row a department, one cell a person. Given
   * the colony's people at the turn before, each cell says how its person
   * changed since (`data-change`: born, died or moved department), which a
   * frame played in shows as motion.
   */
  function grid(people, side, label, before) {
    var was = {};
    (before || []).forEach(function (person) { was[person[0]] = person; });
    var box = el('div', 'lp-grid');
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', label);
    var byDepartment = {};
    people.forEach(function (person) {
      (byDepartment[person[1]] = byDepartment[person[1]] || []).push(person);
    });
    run.departments.forEach(function (department, index) {
      var row = byDepartment[index];
      if (!row) return;
      var line = el('div', 'lp-grid-row');
      line.appendChild(el('span', 'lp-dept', departmentMark(department)));
      var cells = el('span', 'lp-cells');
      row.forEach(function (person) {
        var cell = el('span', 'lp-cell lp-cell-' + side);
        cell.setAttribute('data-alive', String(person[2]));
        if (person[3] === 1) cell.setAttribute('data-named', '1');
        var earlier = before ? was[person[0]] : null;
        var change = !before ? '' : !earlier ? (person[2] === 1 ? 'born' : '')
          : earlier[2] === 1 && person[2] === 0 ? 'died' : earlier[1] !== person[1] && person[2] === 1 ? 'moved' : '';
        if (change) cell.setAttribute('data-change', change);
        cells.appendChild(cell);
      });
      line.appendChild(cells);
      box.appendChild(line);
    });
    return box;
  }

  function aliveOf(people) {
    var count = 0;
    for (var i = 0; i < people.length; i++) if (people[i][2] === 1) count++;
    return count;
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
          // A turn's value counts in from the turn before's when the frame is played in.
          var from = index < last() ? valueAt(m, turn - 1, side) : null;
          if (typeof value === 'number' && typeof from === 'number' && from !== value) {
            cell.setAttribute('data-from', String(from));
            cell.setAttribute('data-to', String(value));
            cell.setAttribute('data-measure-index', String(m));
          }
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
   * One frame: what happened, then the table of measures beside it from
   * 1,100 px and under it below. `underTable`, when given, stands under the
   * table in its column (the verdict's measures where the colonies end
   * furthest apart).
   */
  function frameBox(kind, story, index, underTable) {
    var box = el('div', 'lp-frame lp-frame-' + kind);
    box.appendChild(story);
    var table = measuresTable(index);
    if (table) {
      var tableBox = el('div', 'lp-measures-box');
      tableBox.appendChild(table);
      if (underTable) tableBox.appendChild(underTable);
      box.appendChild(tableBox);
    } else if (underTable) {
      story.appendChild(underTable);
    }
    return box;
  }

  // -------------------------------------------------------------- frames

  function drawStart() {
    var start = run.start;
    var story = el('div', 'lp-story lp-start');
    var named = start.people.filter(function (person) { return person[3] === 1; });
    story.appendChild(el('p', 'lp-start-line',
      'Both colonies start with the same ' + start.people.length + ' people, these ' + named.length +
      ' among them. Each leader’s decisions make them diverge.'));
    story.lastChild.setAttribute('data-text', 'body');

    var leaders = el('div', 'lp-leaders');
    run.leaders.forEach(function (leader, index) {
      var card = el('div', 'lp-leader');
      var name = el('p', 'lp-name');
      name.setAttribute('data-text', 'body');
      name.appendChild(swatch(index));
      name.appendChild(doc.createTextNode((index + 1) + ' ' + leader.name + ', ' + leader.archetype));
      card.appendChild(name);
      var traits = el('ul', 'lp-traits');
      traits.setAttribute('aria-label', leader.name + '’s HEXACO profile');
      TRAITS.forEach(function (trait) {
        var value = leader.hexaco && leader.hexaco[trait[0]];
        if (typeof value === 'number') traits.appendChild(el('li', '', trait[1] + ' ' + value.toFixed(2)));
      });
      if (traits.children.length) card.appendChild(traits);
      leaders.appendChild(card);
    });
    story.appendChild(leaders);

    var people = el('div', 'lp-start-people');
    people.appendChild(grid(start.people, 'start', 'Turn 0: the ' + start.people.length + ' people both colonies start with'));
    var list = el('ul', 'lp-named');
    named.forEach(function (person) {
      var item = el('li');
      item.appendChild(el('span', 'lp-named-name', run.names[person[0]]));
      item.appendChild(el('span', 'lp-named-dept', departmentMark(run.departments[person[1]])));
      list.appendChild(item);
    });
    people.appendChild(list);
    story.appendChild(people);
    return frameBox('start', story, 0);
  }

  /** The open list of forged tools, if any: one at a time, closed by Escape, a press outside it or a change of frame. */
  var openTools = null;

  function closeTools(returnFocus) {
    if (!openTools) return;
    var open = openTools;
    openTools = null;
    open.list.hidden = true;
    open.key.setAttribute('aria-expanded', 'false');
    if (returnFocus) open.key.focus();
  }

  doc.addEventListener('pointerdown', function (event) {
    if (openTools && !openTools.box.contains(event.target)) closeTools(false);
  });
  doc.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && openTools) {
      event.preventDefault();
      closeTools(true);
    }
  });

  /**
   * A turn's tool line: how many tools the departments forged and how many
   * passed; with tools, a key that opens the list of them (each tool's name,
   * department, result and score) over the frame, so the panel keeps its
   * height. Opening it holds the replay on the frame.
   */
  function toolLine(tools) {
    if (!tools.length) return el('span', 'lp-tool', toolWords(tools));
    var box = el('span', 'lp-tool-box');
    var key = el('button', 'lp-tool lp-tool-key', toolWords(tools));
    key.type = 'button';
    key.setAttribute('aria-expanded', 'false');
    var list = el('ul', 'lp-tool-list');
    list.id = 'lp-tools-' + (++toolLists);
    list.hidden = true;
    list.setAttribute('aria-label', 'Tools the departments forged');
    tools.forEach(function (tool) {
      list.appendChild(el('li', '', tool.name + ' · ' + departmentMark(tool.department) + ' · ' + (tool.passed ? 'passed ' : 'failed ') + tool.score.toFixed(2)));
    });
    key.setAttribute('aria-controls', list.id);
    key.addEventListener('click', function () {
      if (openTools && openTools.key === key) return closeTools(false);
      closeTools(false);
      if (playing) setPlaying(false);
      list.hidden = false;
      key.setAttribute('aria-expanded', 'true');
      openTools = { box: box, key: key, list: list };
    });
    box.addEventListener('focusout', function (event) {
      if (openTools && openTools.key === key && !box.contains(event.relatedTarget)) closeTools(false);
    });
    box.appendChild(key);
    box.appendChild(list);
    return box;
  }

  /** What the departments forged in a turn, in a few words: how many tools and how many the judge passed. */
  function toolWords(tools) {
    if (!tools.length) return 'no tool forged';
    var passed = tools.filter(function (tool) { return tool.passed; }).length;
    return tools.length + (tools.length === 1 ? ' tool, ' : ' tools, ') + passed + ' passed';
  }

  /** A colony's people at a frame: the grid and the count of the living, the born and the dead. */
  function colony(side, people, label, before) {
    var box = el('div', 'lp-side-grid');
    var aliveNow = aliveOf(people);
    box.appendChild(grid(people, side === 0 ? 'a' : 'b', label + ', ' + aliveNow + ' people alive', before));
    var born = people.length - run.start.people.length;
    var died = people.length - aliveNow;
    box.appendChild(el('p', 'lp-figures', aliveNow + ' alive · ' + born + ' born · ' + died + ' died'));
    return box;
  }

  function leaderName(index) {
    var leader = run.leaders[index];
    var name = el('p', 'lp-name');
    name.setAttribute('data-text', 'body');
    name.appendChild(swatch(index));
    name.appendChild(doc.createTextNode((index + 1) + ' ' + leader.name + ', ' + leader.archetype));
    return name;
  }

  function drawSide(index, side, turn, before) {
    var leader = run.leaders[index];
    var card = el('article', 'lp-side lp-side-' + (index === 0 ? 'a' : 'b'));
    card.appendChild(leaderName(index));
    card.appendChild(el('p', 'lp-tag', 'T' + turn + ' · ' + (side.emergent ? 'EVENT DIRECTOR' : 'SCENARIO')));
    var event = el('p', 'lp-event', side.event);
    event.title = side.event;
    card.appendChild(event);
    var decision = el('p', 'lp-decision', side.decision);
    decision.setAttribute('data-text', 'body');
    decision.title = side.decision;
    card.appendChild(decision);
    var mark = el('p', 'lp-outcome-row');
    mark.appendChild(el('span', 'lp-outcome', OUTCOMES[side.outcome] || ''));
    mark.appendChild(toolLine(side.tools));
    card.appendChild(mark);
    card.appendChild(colony(index, side.people, 'Turn ' + turn + ': ' + leader.name + '’s colony', before));
    return card;
  }

  function drawTurn(current) {
    var story = el('div', 'lp-story lp-sides');
    // Each colony's people at the turn before: turn 1 follows the people both start with.
    var earlier = current.turn > 1 ? run.frames[current.turn - 2] : null;
    var before = function (index) { return earlier ? earlier.sides[index].people : run.start.people; };
    story.appendChild(drawSide(0, current.sides[0], current.turn, before(0)));
    story.appendChild(drawSide(1, current.sides[1], current.turn, before(1)));
    return frameBox('turn', story, current.turn);
  }

  /** The measures where the colonies end furthest apart, by the share of the larger value the gap is, most first. */
  function splits() {
    var found = [];
    measures().forEach(function (measure, index) {
      var a = valueAt(index, run.turns, 0);
      var b = valueAt(index, run.turns, 1);
      if (a === null || b === null || aheadOf(a, b, measure) === -1) return;
      var larger = Math.max(Math.abs(a), Math.abs(b));
      found.push({ measure: measure, a: a, b: b, share: larger ? Math.abs(a - b) / larger : 0 });
    });
    found.sort(function (x, y) { return y.share - x.share; });
    return found.slice(0, SPLITS);
  }

  /** The measures where the colonies end furthest apart, as the verdict lists them: each with both colonies' values. */
  function splitList() {
    var found = splits();
    if (!found.length) return null;
    var box = el('div', 'lp-splits-box');
    var intro = el('p', 'lp-splits-line', 'They end furthest apart on:');
    intro.setAttribute('data-text', 'body');
    box.appendChild(intro);
    var list = el('ul', 'lp-splits');
    list.setAttribute('data-text', 'body');
    found.forEach(function (split) {
      var item = el('li', 'lp-split');
      item.appendChild(el('span', 'lp-split-name', split.measure.label + ' '));
      [split.a, split.b].forEach(function (value, side) {
        if (side === 1) item.appendChild(doc.createTextNode(' vs '));
        var figure = el('span', 'lp-split-value');
        figure.appendChild(swatch(side));
        figure.appendChild(unseen(run.leaders[side].name + ' '));
        figure.appendChild(doc.createTextNode(valueText(value, split.measure)));
        item.appendChild(figure);
      });
      if (split.measure.unit) item.appendChild(doc.createTextNode(' ' + split.measure.unit));
      list.appendChild(item);
    });
    box.appendChild(list);
    return box;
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

  function drawVerdict() {
    var story = el('div', 'lp-story lp-end');
    var verdict = el('p', 'lp-verdict', verdictWords());
    verdict.setAttribute('data-text', 'body');
    story.appendChild(verdict);
    var ends = el('div', 'lp-sides lp-ends');
    var end = run.frames[run.turns - 1];
    for (var index = 0; index < 2; index++) {
      var card = el('article', 'lp-side lp-side-' + (index === 0 ? 'a' : 'b'));
      card.appendChild(leaderName(index));
      card.appendChild(colony(index, end.sides[index].people, 'The verdict: ' + run.leaders[index].name + '’s colony'));
      ends.appendChild(card);
    }
    story.appendChild(ends);
    if (runHeld) {
      var row = el('p', 'lp-watch-row');
      var watch = el('a', 'lp-watch', 'Watch the whole run');
      watch.href = watchHref(1, true);
      watch.setAttribute('data-lp-demo', 'replay');
      row.appendChild(watch);
      story.appendChild(row);
    }
    // The measures where the colonies end furthest apart stand under the
    // table from 1,100 px, so the verdict is no taller than a turn; below
    // that they follow the winner (assets/landing.css).
    return frameBox('verdict', story, last(), splitList());
  }

  /** The words a screen reader hears for a frame when a press changes it. */
  function said(index) {
    if (index === 0) return 'Turn 0. Both colonies start with the same ' + run.start.people.length + ' people.';
    if (index === last()) return ('Verdict. ' + verdictWords() + ' ' + splitWords()).trim();
    var sides = run.frames[index - 1].sides;
    var words = 'Turn ' + index + '. ';
    for (var i = 0; i < 2; i++) {
      words += run.leaders[i].name + ': ' + sides[i].decision + ' ' + (OUTCOMES[sides[i].outcome] || '') + '. ';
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

  /**
   * Puts frame `index` on the stage. A frame played in (`moving`) moves as it
   * comes, as Watch's turns do: its crises slide in, its people born since
   * the turn before grow in, the dead fade to their outline and those who
   * changed department slide into their row, its gap marks and trend lines
   * draw in, and each figure counts from the turn before's value to its own.
   * A frame stepped to, and every frame under reduced motion, shows at once.
   */
  function drawContent(index, moving) {
    closeTools(false);
    counting++;
    var motionOn = Boolean(moving) && !reducedNow();
    stage.setAttribute('data-motion', motionOn ? 'play' : 'still');
    var content = turnContents[index];
    var cells = content.querySelectorAll('td[data-from]');
    for (var i = 0; i < cells.length; i++) {
      cells[i].textContent = cellText(Number(cells[i].getAttribute('data-to')), measures()[Number(cells[i].getAttribute('data-measure-index'))]);
    }
    stage.replaceChildren(content);
    statusFigures.textContent = statusWords(index);
    if (motionOn && cells.length) countIn(cells, counting);
  }

  /**
   * Ends the motion of the frame on screen where it stands, as Pause does on
   * Watch: its figures stop counting at their own values and nothing slides,
   * grows or fades on.
   */
  function stillFrame() {
    counting++;
    stage.setAttribute('data-motion', 'still');
    var list = measures();
    var cells = stage.querySelectorAll('td[data-from]');
    for (var i = 0; i < cells.length; i++) {
      cells[i].textContent = cellText(Number(cells[i].getAttribute('data-to')), list[Number(cells[i].getAttribute('data-measure-index'))]);
    }
  }

  // Reduced motion turned on while the replay plays: the frame on screen settles at once where it
  // stands, and the frames after it show at once at the same pace.
  if (reducedQuery) {
    var onReducedChange = function () {
      if (reducedQuery.matches) stillFrame();
    };
    if (reducedQuery.addEventListener) reducedQuery.addEventListener('change', onReducedChange);
    else if (reducedQuery.addListener) reducedQuery.addListener(onReducedChange);
  }

  /** Counts each figure of the frame on screen from the turn before's value to its own, easing out. */
  function countIn(cells, token) {
    var list = measures();
    var begin = null;
    var stepCount = function (now) {
      if (token !== counting) return;
      if (begin === null) begin = now;
      var progress = Math.min(1, (now - begin) / COUNT_MS);
      var eased = 1 - Math.pow(1 - progress, 3);
      for (var i = 0; i < cells.length; i++) {
        var from = Number(cells[i].getAttribute('data-from'));
        var to = Number(cells[i].getAttribute('data-to'));
        var measure = list[Number(cells[i].getAttribute('data-measure-index'))];
        cells[i].textContent = cellText(progress === 1 ? to : from + (to - from) * eased, measure);
      }
      if (progress < 1) window.requestAnimationFrame(stepCount);
    };
    window.requestAnimationFrame(stepCount);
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

  /**
   * Gives every frame the one height of the tallest at the current width:
   * each frame's table of measures takes the difference, spread over its
   * rows, so turn 0, each turn and the verdict fill the panel to its foot
   * and the controls under it never move. The head keeps its tallest height
   * too.
   */
  function reserveTurnHeight() {
    turnPanel.style.removeProperty('min-height');
    replayHead.style.removeProperty('min-height');
    turnContents.forEach(function (content) {
      content.style.removeProperty('min-height');
      var table = content.querySelector('.lp-measures');
      if (table) table.style.removeProperty('height');
    });
    var tallest = 0;
    var headHeight = 0;
    for (var i = 0; i <= last(); i++) {
      drawContent(i);
      tallest = Math.max(tallest, turnContents[i].getBoundingClientRect().height);
      headHeight = Math.max(headHeight, replayHead.getBoundingClientRect().height);
    }
    for (var j = 0; j <= last(); j++) {
      var content = turnContents[j];
      var table = content.querySelector('.lp-measures');
      drawContent(j);
      // Grow the table until the frame is the tallest's height. Under the
      // story it takes the whole difference; beside it, its column grows to
      // the tallest's height, whichever column is taller now.
      for (var tries = 0; table && tries < 3; tries++) {
        var whole = content.getBoundingClientRect();
        var short = tallest - whole.height;
        if (short <= 0.25) break;
        var column = table.parentNode.getBoundingClientRect();
        var beside = column.height > 0 && Math.abs(column.top - whole.top) < 1;
        var need = beside ? tallest - column.height : short;
        if (need <= 0.25) break;
        table.style.height = (table.getBoundingClientRect().height + need) + 'px';
      }
      content.style.minHeight = tallest + 'px';
    }
    drawContent(at);
    replayHead.style.minHeight = headHeight + 'px';
  }

  function preparePlayback() {
    if (layoutReserved) return;
    layoutReserved = true;
    reserveTurnHeight();
    var stageWidth = stage.getBoundingClientRect().width;
    var resize = function () {
      var width = stage.getBoundingClientRect().width;
      if (width === stageWidth) return;
      stageWidth = width;
      reserveTurnHeight();
    };
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(resize).observe(stage);
    } else {
      window.addEventListener('resize', resize);
    }
    if (doc.fonts && doc.fonts.status === 'loading') doc.fonts.ready.then(reserveTurnHeight);
  }

  function draw(index, announce, moving) {
    at = Math.max(0, Math.min(last(), index));
    drawContent(at, moving);
    var atVerdict = at === last();
    range.value = String(at);
    range.setAttribute('aria-valuetext', atVerdict ? 'Verdict' : 'Turn ' + at + ' of ' + run.turns);
    previousKey.disabled = at === 0;
    nextKey.disabled = atVerdict;
    previousKey.setAttribute('aria-label', at === 0 ? 'Previous turn, unavailable at turn 0' : 'Previous turn');
    nextKey.setAttribute('aria-label', atVerdict ? 'Next turn, unavailable at the verdict' : 'Next turn');
    var items = ticks.children;
    for (var i = 0; i < items.length; i++) items[i].classList.toggle('lp-passed', i <= at);
    // The links into the demo open Watch on the frame shown.
    var place = at === 0 ? null : (atVerdict ? 'end' : at);
    if (openLink) openLink.setAttribute('href', watchHref(place));
    if (promptLink) promptLink.setAttribute('href', watchHref(place));
    if (announce) spoken.textContent = said(at);
  }

  function setPlaying(on) {
    playing = on;
    frame.setAttribute('data-playing', on ? 'true' : 'false');
    clearTimeout(timer);
    if (on) {
      playKey.textContent = 'Pause';
      timer = setTimeout(tick, FRAME_MS);
    } else {
      playKey.textContent = at === last() && started ? 'Play again' : 'Play';
    }
  }

  function tick() {
    if (!playing) return;
    draw(at + 1, false, true);
    if (at >= last()) {
      setPlaying(false);
      send('lp_replay', { action: 'end', motion: motionNow() }, true);
      return;
    }
    timer = setTimeout(tick, FRAME_MS);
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

  function setup(digest) {
    run = digest;
    ranges = [];
    turnContents = [drawStart()].concat(run.frames.map(drawTurn), [drawVerdict()]);
    figuresLine.textContent = run.scenario + ' · 2 leaders · ' + run.turns + ' turns · seed ' + run.seed;
    showPrompt();
    range.max = String(last());
    ticks.replaceChildren();
    for (var i = 0; i <= last(); i++) ticks.appendChild(el('li', '', i === last() ? 'VERDICT' : 'T' + i));
    controls.hidden = false;
    problem.hidden = true;
    frame.setAttribute('data-state', 'ready');

    playKey.addEventListener('click', function () {
      if (playing) {
        setPlaying(false);
        stillFrame();
        send('lp_replay', { action: 'pause', motion: motionNow() }, true);
        return;
      }
      var again = at === last();
      if (again) draw(0, false);
      preparePlayback();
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

    draw(reduced ? last() : 0, false);
    setPlaying(false);
    // Every frame holds the panel's one height at every width, at rest under
    // reduced motion as in play, so stepping moves nothing under the panel.
    preparePlayback();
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
    controls.hidden = true;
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
    again.addEventListener('click', load);
    var row = el('p', 'lp-problem-row');
    if (kind === 'offline') {
      again.hidden = true;
      window.addEventListener('online', function () { again.hidden = false; }, { once: true });
    }
    row.appendChild(again);
    row.appendChild(demo);
    problem.appendChild(row);
  }

  function load() {
    frame.setAttribute('data-state', 'loading');
    window.fetch('/landing-replay.json', { credentials: 'same-origin' })
      .then(function (response) {
        if (response.status === 404) return 'empty';
        if (!response.ok) throw new Error('status ' + response.status);
        return response.json();
      })
      .then(function (digest) {
        if (digest === 'empty') return showProblem('empty');
        if (!digest || !digest.frames || !digest.leaders || digest.leaders.length !== 2) throw new Error('not a pair');
        setup(digest);
      })
      .catch(function () {
        showProblem(navigator.onLine === false ? 'offline' : 'error');
      });
  }

  load();
})();
