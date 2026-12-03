/**
 * The landing page's first screen: the install line's copy key, the landing
 * page's count events (the look switch's among them: the header,
 * assets/site-header.js, sets the look), and the replay of one saved pair run.
 *
 * The replay draws both timelines of the run from the digest the dashboard's
 * build writes (src/dashboard/src/landing/replayDigest.ts), which the server
 * sends at GET /landing-replay.json. It asks no model and no other site for
 * anything. Frame 0 is turn 0, the people both colonies start with; frames 1
 * to N are the run's turns, each leader's colony side by side with the turn's
 * event, the leader's decision, its outcome and the tools the departments
 * forged; the last frame is the verdict. It plays once by itself when it
 * can be paused with the key fully in view and stops at the verdict. Under
 * reduced motion it rests on the verdict until a press.
 *
 * The replay's head says what the run started from, as the digest holds it:
 * PROMPT and the brief in quotation marks, or SCENARIO and the scenario
 * file's own words. The text keeps the lines the stylesheet reserves for it,
 * cut at a word with an ellipsis when it is longer; its title and the words
 * a screen reader reads hold the whole text.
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

  doc.addEventListener('click', function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a[data-lp-demo]') : null;
    if (link) send('lp_demo_open', { from: link.getAttribute('data-lp-demo'), state: 'unknown' }, true);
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
  var verdictLine = frame.querySelector('.lp-verdict');
  var controls = frame.querySelector('.lp-controls');
  var playKey = frame.querySelector('.lp-play');
  var range = frame.querySelector('.lp-range');
  var ticks = frame.querySelector('.lp-ticks');
  var previousKey = frame.querySelector('.lp-prev');
  var nextKey = frame.querySelector('.lp-next');
  var spoken = frame.querySelector('.lp-sr');
  var problem = frame.querySelector('.lp-replay-problem');
  var promptBox = frame.querySelector('.lp-prompt');
  var promptLabel = frame.querySelector('.lp-prompt-label');
  var promptText = frame.querySelector('.lp-prompt-text');
  var promptCut = frame.querySelector('.lp-prompt-cut');
  var promptFull = frame.querySelector('.lp-prompt-full');

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var motion = reduced ? 'reduced' : 'full';
  /** About 20 s for the run's eight frames. */
  var FRAME_MS = 2500;
  var OUTCOMES = {
    risky_success: 'RISKY WIN',
    risky_failure: 'RISKY LOSS',
    conservative_success: 'SAFE WIN',
    conservative_failure: 'SAFE LOSS',
  };

  var run = null;
  var turnContents = [];
  var layoutReserved = false;
  var promptWatched = false;
  var at = 0;
  var timer = 0;
  var playing = false;
  var started = false;
  var stepped = false;

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function last() { return run.turns + 1; }

  /** A department's mark in the grid: its first three letters, as the dashboard abbreviates them. */
  function departmentMark(name) {
    return String(name).slice(0, 3).toUpperCase();
  }

  /** The grid of one colony: one row a department, one cell a person. */
  function grid(people, side, label) {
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

  function drawStart() {
    var start = run.start;
    var box = el('div', 'lp-start');
    var named = start.people.filter(function (person) { return person[3] === 1; });
    box.appendChild(el('p', 'lp-start-line',
      'Both colonies start with the same ' + start.people.length + ' people, these ' + named.length +
      ' among them. Each leader’s decisions make them diverge.'));
    box.lastChild.setAttribute('data-text', 'body');
    box.appendChild(grid(start.people, 'start', 'Turn 0: the ' + start.people.length + ' people both colonies start with'));
    var list = el('ul', 'lp-named');
    named.forEach(function (person) {
      var item = el('li');
      item.appendChild(el('span', 'lp-named-name', run.names[person[0]]));
      item.appendChild(el('span', 'lp-named-dept', departmentMark(run.departments[person[1]])));
      list.appendChild(item);
    });
    box.appendChild(list);
    return box;
  }

  function drawSide(index, side, turn) {
    var leader = run.leaders[index];
    var card = el('article', 'lp-side lp-side-' + (index === 0 ? 'a' : 'b'));
    var name = el('p', 'lp-name');
    name.setAttribute('data-text', 'body');
    var swatch = el('span', 'lp-swatch');
    swatch.setAttribute('aria-hidden', 'true');
    name.appendChild(swatch);
    name.appendChild(doc.createTextNode((index + 1) + ' ' + leader.name + ', ' + leader.archetype));
    card.appendChild(name);

    var body = el('div', 'lp-side-body');
    var left = el('div', 'lp-side-grid');
    var aliveNow = aliveOf(side.people);
    left.appendChild(grid(side.people, index === 0 ? 'a' : 'b',
      'Turn ' + turn + ': ' + leader.name + '’s colony, ' + aliveNow + ' people alive'));
    var born = side.people.length - run.start.people.length;
    var died = side.people.length - aliveNow;
    left.appendChild(el('p', 'lp-figures', aliveNow + ' alive · ' + born + ' born · ' + died + ' died · morale ' + Math.round(side.morale * 100) + '%'));
    body.appendChild(left);

    var log = el('div', 'lp-side-log');
    log.appendChild(el('p', 'lp-tag', 'T' + turn + ' · ' + (side.emergent ? 'EVENT DIRECTOR' : 'SCENARIO')));
    log.appendChild(el('p', 'lp-event', side.event));
    var decision = el('p', 'lp-decision', side.decision);
    decision.setAttribute('data-text', 'body');
    log.appendChild(decision);
    var mark = el('p', 'lp-outcome-row');
    mark.appendChild(el('span', 'lp-outcome', OUTCOMES[side.outcome] || ''));
    log.appendChild(mark);
    if (side.tools.length) {
      var tools = el('ul', 'lp-tools');
      tools.setAttribute('aria-label', 'Tools the departments forged');
      side.tools.forEach(function (tool) {
        var item = el('li', 'lp-tool');
        item.appendChild(el('span', 'lp-tool-name', tool.name));
        item.appendChild(el('span', 'lp-tool-dept', departmentMark(tool.department)));
        var verdict = el('span', 'lp-tool-judge ' + (tool.passed ? 'lp-pass' : 'lp-fail'));
        var glyph = el('span', 'lp-judge-glyph');
        glyph.setAttribute('aria-hidden', 'true');
        verdict.appendChild(glyph);
        verdict.appendChild(doc.createTextNode((tool.passed ? 'PASS ' : 'FAIL ') + tool.score.toFixed(2)));
        item.appendChild(verdict);
        tools.appendChild(item);
      });
      log.appendChild(tools);
    }
    body.appendChild(log);
    card.appendChild(body);
    return card;
  }

  /** The words a screen reader hears for a frame when a press changes it. */
  function said(index) {
    if (index === 0) return 'Turn 0. Both colonies start with the same ' + run.start.people.length + ' people.';
    var turn = Math.min(index, run.turns);
    var sides = run.frames[turn - 1].sides;
    var words = (index === last() ? 'Verdict. ' + verdictWords() + ' ' : 'Turn ' + turn + '. ');
    if (index !== last()) {
      for (var i = 0; i < 2; i++) {
        words += run.leaders[i].name + ': ' + sides[i].decision + ' ' + (OUTCOMES[sides[i].outcome] || '') + '. ';
      }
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

  function drawTurn(current) {
    var sides = el('div', 'lp-sides');
    sides.appendChild(drawSide(0, current.sides[0], current.turn));
    sides.appendChild(drawSide(1, current.sides[1], current.turn));
    return sides;
  }

  function statusWords(index) {
    var current = run.frames[Math.min(index, run.turns) - 1];
    var year = current ? current.year : run.start.year;
    var cost = current ? current.cost : { usd: 0, tokens: 0 };
    return (index === last() ? 'VERDICT' : 'T' + index) + ' · Y' + year + ' · ' + money(cost.usd) + ' · ' + thousands(cost.tokens);
  }

  function drawContent(index) {
    stage.replaceChildren(turnContents[Math.min(index, run.turns)]);
    verdictLine.hidden = index !== last();
    statusFigures.textContent = statusWords(index);
  }

  /** The words the head shows for a run's input: a brief in quotation marks, a scenario's own words as they stand. */
  function promptWords(words) {
    return run.input.kind === 'brief' ? '\u201c' + words + '\u201d' : words;
  }

  /** The first `count` words, without the stop or comma they end on, and an ellipsis. */
  function cutAfter(words, count) {
    return words.slice(0, count).join(' ').replace(/[\s.,;:!?\u2013\u2014-]+$/, '') + '\u2026';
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
      if (fits(promptWords(characters.slice(0, count).join('') + '\u2026'))) fewest = count;
      else most = count - 1;
    }
    fits(promptWords(characters.slice(0, fewest).join('') + '\u2026'));
  }

  function showPrompt() {
    var input = run.input;
    if (!input || (input.kind !== 'brief' && input.kind !== 'premise') || typeof input.text !== 'string' || !input.text.trim()) {
      promptBox.hidden = true;
      return;
    }
    promptLabel.textContent = input.kind === 'brief' ? 'PROMPT' : 'SCENARIO';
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

  /** Reserve the tallest turn and status at the current width, including the verdict. */
  function reserveTurnHeight() {
    turnPanel.style.removeProperty('min-height');
    replayHead.style.removeProperty('min-height');
    var turnHeight = 0;
    var headHeight = 0;
    for (var i = 0; i <= last(); i++) {
      drawContent(i);
      turnHeight = Math.max(turnHeight, turnPanel.getBoundingClientRect().height);
      headHeight = Math.max(headHeight, replayHead.getBoundingClientRect().height);
    }
    drawContent(at);
    turnPanel.style.minHeight = turnHeight + 'px';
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

  function draw(index, announce) {
    at = Math.max(0, Math.min(last(), index));
    drawContent(at);
    var atVerdict = at === last();
    range.value = String(at);
    range.setAttribute('aria-valuetext', atVerdict ? 'Verdict' : 'Turn ' + at + ' of ' + run.turns);
    previousKey.disabled = at === 0;
    nextKey.disabled = atVerdict;
    previousKey.setAttribute('aria-label', at === 0 ? 'Previous turn, unavailable at turn 0' : 'Previous turn');
    nextKey.setAttribute('aria-label', atVerdict ? 'Next turn, unavailable at the verdict' : 'Next turn');
    var items = ticks.children;
    for (var i = 0; i < items.length; i++) items[i].classList.toggle('lp-passed', i <= at);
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
    draw(at + 1, false);
    if (at >= last()) {
      setPlaying(false);
      send('lp_replay', { action: 'end', motion: motion }, true);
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
    send('lp_replay', { action: 'step', motion: motion }, true);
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
    turnContents = [drawStart()].concat(run.frames.map(drawTurn));
    verdictLine.textContent = verdictWords();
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
        send('lp_replay', { action: 'pause', motion: motion }, true);
        return;
      }
      var again = at === last();
      if (again) draw(0, false);
      preparePlayback();
      started = true;
      setPlaying(true);
      send('lp_replay', { action: again ? 'again' : 'play', motion: motion }, true);
    });
    previousKey.addEventListener('click', function () { step(at - 1); });
    nextKey.addEventListener('click', function () { step(at + 1); });
    range.addEventListener('input', function () {
      selectFrame(Number(range.value));
    });
    range.addEventListener('change', function () {
      send('lp_replay', { action: 'step', motion: motion }, true);
    });

    draw(reduced ? last() : 0, false);
    setPlaying(false);
    if (reduced) return;
    preparePlayback();
    var begin = function () {
      if (started || stepped) return;
      started = true;
      setPlaying(true);
      var countStart = function () {
        send('lp_replay', { action: 'auto_start', motion: motion }, true);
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
