/*
 * The consent bar of the hosted demo at paracosm.agentos.sh, and the
 * analytics it gates.
 *
 * The server adds this script, its stylesheet and its configuration (the
 * JSON element #paracosm-consent-config) to the pages it sends in
 * hosted_demo mode (src/server/site-analytics.ts). Three purposes:
 *   count    Plausible, cookieless, on until the visitor turns it off. Page
 *            views and the dashboard's named events go to this site's own
 *            POST /api/event, which forwards the page's public address and
 *            no referrer.
 *   measure  Google Analytics 4 and PostHog, off until the visitor turns it on.
 *   record   Microsoft Clarity, off until the visitor turns it on.
 * The bar offers only the purposes whose tool this build configures. No
 * vendor script loads before its purpose's yes. A privacy signal (the
 * Sec-GPC or DNT header the server saw, navigator.globalPrivacyControl or
 * navigator.doNotTrack) turns every purpose off, the count included, and
 * shows no bar; the footers' control then explains the signal instead.
 *
 * The answer is kept per purpose in localStorage under
 * analytics_consent_purposes, with when it was given, the record's version
 * and a hash of every word the bar shows (WORDS): a SHA-256 in hex where
 * the browser has Web Crypto's digest, and an FNV-1a, written
 * "fnv1a32-<8 hex digits>", where it has none (a page that is not a secure
 * context). A stored answer counts only when it has the current version
 * and the current words' hash; any other record counts as none, so the bar
 * asks again. The hash is worked out before the bar appears, so no key can
 * save without it. When the browser refuses to store an answer, the answer
 * just given is the one this page runs, and the bar says it could not be
 * saved.
 *
 * plausible_ignore is "true" exactly when the count is off, the flag
 * Plausible's own tracker reads. It holds while no current answer is
 * stored, so an earlier Reject all keeps the count off until a new answer.
 * Any element with data-consent-open (the footers' Analytics choices)
 * reopens the choices. Turning recordings off ends Clarity on the page
 * without reloading it (withdrawRecord).
 *
 * Nothing but the count runs for an operator: while an admin token is held
 * (paracosm:adminToken, or the dashboard's paracosm:admin-token-changed
 * event) or the address carries a token or load parameter, measure and
 * record stop. When the token is cleared, in this tab or another, the
 * visitor's answer runs again: measure at once, record from the next page.
 *
 * window.paracosmConsent.allows(purpose), read-only, tells the dashboard
 * whether measure or record runs on the page now, so its own events go to
 * Google Analytics and Clarity only under their purposes' yes
 * (src/dashboard/src/analytics/forgeEvents.ts).
 */
(function () {
  'use strict';

  var STORE_KEY = 'analytics_consent_purposes';
  var IGNORE_KEY = 'plausible_ignore';
  var STORE_VERSION = 1;

  var configNode = document.getElementById('paracosm-consent-config');
  if (!configNode || window.__paracosmConsent) return;
  var config;
  try {
    config = JSON.parse(configNode.textContent || '{}');
  } catch (error) {
    return;
  }
  /** What a test or a support person can read: the words the bar shows and their hash. */
  var exposed = { words: null, hash: '' };
  window.__paracosmConsent = exposed;

  var publicPath = config.path;
  var simDocument = publicPath === '/sim';
  var missing = config.missingKind === 'page' || config.missingKind === 'docs';
  var GA_ID = typeof config.ga === 'string' && /^G-[A-Z0-9]{6,16}$/.test(config.ga) ? config.ga : '';
  var POSTHOG_KEY = typeof config.posthog === 'string' && /^phc_[A-Za-z0-9]{20,100}$/.test(config.posthog) ? config.posthog : '';
  var CLARITY_ID = typeof config.clarity === 'string' && /^[a-z0-9]{6,16}$/.test(config.clarity) ? config.clarity : '';

  /** The purposes this page offers: the count always, the others when the build carries their id. */
  var RUNS = { count: true, measure: GA_ID !== '' || POSTHOG_KEY !== '', record: CLARITY_ID !== '' };
  var PURPOSES = ['count', 'measure', 'record'];

  var signal = config.signal === true ||
    navigator.globalPrivacyControl === true ||
    navigator.doNotTrack === '1' ||
    window.doNotTrack === '1';

  // ---------------------------------------------------------------- words

  var VENDOR_NAMES = [];
  var measureVendors = [GA_ID && 'Google Analytics', POSTHOG_KEY && 'PostHog'].filter(Boolean).join(' and ');
  if (GA_ID) VENDOR_NAMES.push('Google Analytics');
  if (POSTHOG_KEY) VENDOR_NAMES.push('PostHog');
  if (RUNS.record) VENDOR_NAMES.push('Microsoft Clarity');

  var vendorList = VENDOR_NAMES.length > 1
    ? VENDOR_NAMES.slice(0, -1).join(', ') + ' and ' + VENDOR_NAMES[VENDOR_NAMES.length - 1]
    : VENDOR_NAMES[0];

  /** Every word the bar shows, and nothing else: their hash is kept with the answer. */
  var WORDS = {
    region: 'Analytics choices',
    choices: 'Choose what runs',
    lead: 'Plausible counts visits to Paracosm without cookies.' +
      (VENDOR_NAMES.length ? ' ' + vendorList + (VENDOR_NAMES.length > 1 ? ' run' : ' runs') + ' only if you turn ' + (VENDOR_NAMES.length > 1 ? 'them' : 'it') + ' on.' : '') +
      ' Change your answer at any time under Analytics choices at the bottom of the page.',
    privacy: 'How each tool works',
    reject: 'Reject all',
    choose: 'Choose',
    accept: 'Accept all',
    save: 'Save choices',
    close: 'Close',
    alwaysOn: 'Always on',
    signalTitle: 'Privacy signal',
    signal: 'Your browser asks sites not to track you, so nothing optional runs on this site: no visit count and no analytics tools.',
    notSaved: 'Your choice could not be saved on this device, so it holds only until you leave this page.',
    rows: [
      { id: 'necessary', name: 'Strictly necessary', vendor: '', text: 'The dashboard’s two cookies, which keep your scenario pick and your runs with this browser.' },
      { id: 'count', name: 'Count visits', vendor: 'Plausible', text: 'Counts page views and actions on the dashboard, with no cookie. Our server holds your IP address in memory for one minute to limit repeated counts. Plausible receives your browser’s full User-Agent and your IP address, uses them for a daily visitor identifier, your browser and device and an approximate location, and stores neither.' },
      { id: 'measure', name: 'Measure use', vendor: measureVendors, text: (GA_ID ? (POSTHOG_KEY ? 'Google Analytics uses cookies to measure visits. Google signals and ad personalization stay off.' : 'Sets cookies that tell visits apart, to show how each page is used. Google signals and ad personalization stay off.') : '') + (POSTHOG_KEY ? (GA_ID ? ' ' : '') + 'PostHog measures page views and run activity without analytics cookies.' : '') },
      { id: 'record', name: 'Record sessions', vendor: 'Microsoft Clarity', text: 'Records clicks and scrolling as replays and heatmaps, with the page’s text and images masked.' },
    ].filter(function (row) { return row.id === 'necessary' || RUNS[row.id]; }),
  };
  exposed.words = WORDS;

  /** The hash of WORDS kept with an answer; set before the bar starts. */
  var wordsHash = '';

  /** FNV-1a, for a browser with no SHA-256 digest (a page that is not a secure context). */
  function fnv(text) {
    var hash = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return 'fnv1a32-' + ('0000000' + hash.toString(16)).slice(-8);
  }

  /** A SHA-256 of WORDS as JSON, in hex; FNV-1a where the browser has no digest. */
  function digestWords() {
    var text = JSON.stringify(WORDS);
    try {
      if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
        return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (digest) {
          return Array.prototype.map.call(new Uint8Array(digest), function (byte) {
            return ('0' + byte.toString(16)).slice(-2);
          }).join('');
        }, function () { return fnv(text); });
      }
    } catch (error) { /* no digest: FNV-1a below */ }
    return Promise.resolve(fnv(text));
  }

  // -------------------------------------------------------------- storage

  function readLocal(key) {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  }

  /** Writes or removes a value; false when the browser refuses. */
  function writeLocal(key, value) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  /** The answer given on this page, and whether it wins over storage because storing it failed. */
  var pageAnswer = null;
  var pageWins = false;

  /**
   * A stored record as an answer, or null when it is not a record of the
   * current version given to the current words, with a yes or no for every
   * purpose this page offers. A purpose the page does not offer is off.
   */
  function parseRecord(raw) {
    if (!raw || !wordsHash) return null;
    var record;
    try { record = JSON.parse(raw); } catch (error) { return null; }
    if (!record || typeof record !== 'object' || record.version !== STORE_VERSION || record.words !== wordsHash) return null;
    var purposes = record.purposes;
    if (!purposes || typeof purposes !== 'object') return null;
    var answer = {};
    for (var i = 0; i < PURPOSES.length; i++) {
      var id = PURPOSES[i];
      if (RUNS[id] && typeof purposes[id] !== 'boolean') return null;
      answer[id] = RUNS[id] && purposes[id] === true;
    }
    return answer;
  }

  /**
   * The answer this browser holds, or null when it has given none. Storage
   * comes first, so an answer another tab saved later wins over this
   * page's, unless this page's answer could not be stored.
   */
  function readAnswer() {
    if (pageWins) return pageAnswer;
    return parseRecord(readLocal(STORE_KEY));
  }

  var operator = false;
  function thirdPartiesAllowed(address) {
    if (operator || readLocal('paracosm:adminToken')) return false;
    address = address || new URL(location.href);
    return !Array.from(address.searchParams.keys()).some(function (key) {
      return /token/i.test(key) || key === 'load';
    });
  }

  /** What runs on this page: the answer, or the count alone; nothing under a privacy signal. */
  function effective() {
    if (signal) return { count: false, measure: false, record: false };
    var answer = readAnswer();
    // No current answer: the count runs, unless an earlier answer turned it off on this device.
    if (!answer) return { count: RUNS.count && readLocal(IGNORE_KEY) !== 'true', measure: false, record: false };
    var count = answer.count && (pageWins || readLocal(IGNORE_KEY) !== 'true');
    var publicPage = thirdPartiesAllowed();
    return {
      count: count && RUNS.count,
      measure: publicPage && answer.measure && RUNS.measure,
      record: publicPage && answer.record && RUNS.record,
    };
  }

  /** Saves an answer for the purposes this page offers and applies it; false when the browser refused to store it. */
  function save(choice) {
    var purposes = {
      count: RUNS.count && choice.count === true,
      measure: RUNS.measure && choice.measure === true,
      record: RUNS.record && choice.record === true,
    };
    var record = JSON.stringify({ purposes: purposes, at: new Date().toISOString(), words: wordsHash, version: STORE_VERSION });
    var saved = writeLocal(STORE_KEY, record) && readLocal(STORE_KEY) === record;
    // The earlier no to the count is part of the answer: when it cannot be
    // cleared or set, this page's answer wins and the bar says it was not saved.
    var ignoreSaved = writeLocal(IGNORE_KEY, purposes.count ? null : 'true') && readLocal(IGNORE_KEY) === (purposes.count ? null : 'true');
    saved = saved && ignoreSaved;
    pageAnswer = purposes;
    pageWins = !saved;
    if (active.measure && !purposes.measure) withdrawMeasure();
    if (loaded.record && !purposes.record) withdrawRecord();
    apply();
    return saved;
  }

  // -------------------------------------------------------------- vendors

  function inject(src) {
    var script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = src;
    document.head.appendChild(script);
  }

  /** Removes this site's cookies whose names match, for the host and each parent domain. */
  function clearCookies(pattern) {
    var names = document.cookie.split(';').map(function (part) { return part.split('=')[0].trim(); }).filter(function (name) {
      return name && pattern.test(name);
    });
    if (!names.length) return;
    var host = location.hostname;
    // The cookie as set with no domain, then with this host's name, then
    // with each parent domain short of the top-level one (none for an address).
    var domains = ['', host];
    if (!/^[\d.]+$/.test(host) && host.indexOf(':') === -1) {
      var labels = host.split('.');
      for (var i = 1; i < labels.length - 1; i++) domains.push(labels.slice(i).join('.'));
    }
    names.forEach(function (name) {
      domains.forEach(function (domain) {
        document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (domain ? '; domain=' + domain : '');
      });
    });
  }

  /** Whether each tool's script was added to this page, and whether it runs now. */
  var loaded = { measure: false, record: false };
  var active = { measure: false, record: false };

  /*
   * What the dashboard reads before it sends an event of its own: whether a
   * purpose is allowed on this page now. Measure and record also depend on
   * whether their vendors are active. Count follows the effective choice
   * after the bar has read and validated the saved answer.
   * Other code on the page can neither replace it nor change its answer.
   */
  try {
    Object.defineProperty(window, 'paracosmConsent', {
      value: Object.freeze({
        get ready() { return ready; },
        capturePostHog: capturePostHog,
        allows: function (purpose) {
          if (!ready) return false;
          var purposes = effective();
          if (purpose === 'count') return purposes.count;
          if (purpose === 'measure' || purpose === 'record') return purposes[purpose] && active[purpose];
          return false;
        },
      }),
      configurable: false,
      enumerable: false,
      writable: false,
    });
  } catch (error) { /* already defined: the page keeps the first */ }

  function gtag() {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(arguments);
  }

  function measureContext() {
    return { page_location: location.origin + publicPath, page_title: document.title, page_referrer: '' };
  }

  function measurePage() {
    if (GA_ID) gtag('event', 'page_view', measureContext());
    capturePostHog('$pageview', {});
  }

  /** The hosts Google's tag sends its hits to. */
  var GOOGLE_HIT_HOST = /(^|\.)(google-analytics\.com|analytics\.google\.com|google\.com)$/i;

  /**
   * A hit's page fields, cleaned: the page address (dl) becomes the public
   * page's, with no query or fragment, the page path (dp) its path, and the
   * referring address (dr) goes. Returns whether anything changed.
   */
  function cleanHitParams(params) {
    var changed = false;
    if (params.has('dl') && params.get('dl') !== location.origin + publicPath) {
      params.set('dl', location.origin + publicPath);
      changed = true;
    }
    if (params.has('dp') && params.get('dp') !== publicPath) {
      params.set('dp', publicPath);
      changed = true;
    }
    if (params.has('dr')) {
      params.delete('dr');
      changed = true;
    }
    return changed;
  }

  /** The cleaned address of a hit to Google's collect endpoint, or null for any other request. */
  function cleanHitUrl(url) {
    if (typeof Request === 'function' && url instanceof Request) url = url.url;
    if (typeof url !== 'string' && !(url instanceof URL)) return null;
    var text = String(url);
    if (text.indexOf('collect') === -1) return null;
    try {
      var address = new URL(text, location.href);
      if (!GOOGLE_HIT_HOST.test(address.hostname) || !/\/collect$/.test(address.pathname)) return null;
      return cleanHitParams(address.searchParams) ? address.toString() : text;
    } catch (error) {
      return null;
    }
  }

  /** A hit's body, its events one a line ("\r\n" between them), each line's page fields cleaned. */
  function cleanHitBody(body) {
    if (typeof URLSearchParams === 'function' && body instanceof URLSearchParams) body = body.toString();
    if (typeof body !== 'string' || body === '') return body;
    return body.split('\r\n').map(function (line) {
      var params = new URLSearchParams(line);
      return cleanHitParams(params) ? params.toString() : line;
    }).join('\r\n');
  }

  /** Whether a hit's body has to be read before it can be cleaned: a Blob, whose words come only by a promise. */
  function bodyToRead(body) {
    return typeof Blob === 'function' && body instanceof Blob;
  }

  var hitsCleaned = false;

  /**
   * Every hit Google's tag sends from this page carries the public page's
   * address, the one page_location names, whatever the address bar holds:
   * a replay's run id, its turn or a tab. The tag reads the address bar
   * itself for the hits it sends on its own (a page change from the
   * browser's history among them), so its hits are cleaned as they leave,
   * by fetch, sendBeacon, XMLHttpRequest or an image, the ways gtag.js
   * sends them. Every other request passes as it was.
   */
  function cleanGoogleHits() {
    if (hitsCleaned) return;
    hitsCleaned = true;
    var fetchFirst = window.fetch;
    if (typeof fetchFirst === 'function') {
      window.fetch = function (input, init) {
        var clean = cleanHitUrl(input);
        if (clean === null) return fetchFirst.apply(window, arguments);
        var request = typeof Request === 'function' && input instanceof Request ? input : null;
        // A Request carries its own method, headers and body; the init given beside it wins, as fetch's own rule has it.
        var base = request ? {
          method: request.method, headers: request.headers, credentials: request.credentials,
          mode: request.mode, keepalive: request.keepalive, referrerPolicy: request.referrerPolicy,
        } : {};
        var options = Object.assign(base, init && typeof init === 'object' ? init : {});
        var body = init && typeof init === 'object' && 'body' in init ? init.body : null;
        var read = body !== null && body !== undefined
          ? (bodyToRead(body) ? body.text() : Promise.resolve(body))
          : (request && request.method !== 'GET' && request.method !== 'HEAD' ? request.clone().text() : Promise.resolve(undefined));
        return read.then(function (words) {
          if (words !== undefined) options.body = cleanHitBody(words);
          else delete options.body;
          return fetchFirst.call(window, clean, options);
        });
      };
    }
    if (typeof navigator.sendBeacon === 'function') {
      var beaconFirst = navigator.sendBeacon;
      navigator.sendBeacon = function (url, data) {
        var clean = cleanHitUrl(url);
        if (clean === null) return beaconFirst.apply(navigator, arguments);
        // A Blob's words come only by a promise: the beacon leaves once they are read and cleaned, and is reported queued.
        if (bodyToRead(data)) {
          data.text().then(function (words) { beaconFirst.call(navigator, clean, cleanHitBody(words)); });
          return true;
        }
        return beaconFirst.call(navigator, clean, cleanHitBody(data));
      };
    }
    if (typeof XMLHttpRequest === 'function') {
      var openFirst = XMLHttpRequest.prototype.open;
      var sendFirst = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        var clean = cleanHitUrl(url);
        this.__pccGoogleHit = clean !== null;
        if (clean === null) return openFirst.apply(this, arguments);
        var args = Array.prototype.slice.call(arguments);
        args[1] = clean;
        return openFirst.apply(this, args);
      };
      XMLHttpRequest.prototype.send = function (body) {
        if (!this.__pccGoogleHit) return sendFirst.apply(this, arguments);
        if (bodyToRead(body)) {
          var self = this;
          body.text().then(function (words) { sendFirst.call(self, cleanHitBody(words)); });
          return undefined;
        }
        return sendFirst.call(this, cleanHitBody(body));
      };
    }
    var image = typeof HTMLImageElement === 'function' && Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (image && image.set && image.configurable) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        enumerable: image.enumerable,
        get: image.get,
        set: function (value) {
          var clean = cleanHitUrl(value);
          image.set.call(this, clean === null ? value : clean);
        },
      });
    }
  }

  function canRecord(url) {
    if (missing) return false;
    if (!simDocument && url.pathname !== '/sim' && !url.pathname.startsWith('/sim/')) return true;
    return !url.searchParams.has('find') && !url.searchParams.has('person');
  }

  var posthogClient = null;
  var posthogLoading = false;
  var pendingMeasures = [];

  /** The run metrics PostHog keeps as numbers. */
  var METRICS = ['count', 'duration_ms', 'cost_usd', 'tokens'];
  /**
   * The shape of a fixed field PostHog keeps beside the metrics: a short
   * lower-case key, and a short value from a fixed list, such as `pair`,
   * `13_plus`, `0.5`, `2-4` or `25+`. The lists themselves are the
   * dashboard's (src/analytics/first-screen-events.ts and
   * src/dashboard/src/analytics/forgeEvents.ts), which checks each event's
   * fields before it hands them here, as it does for Google Analytics;
   * tests/analytics/first-screen-events.test.ts holds every listed value to
   * this shape. A value with a capital, a space, a slash, a colon or more
   * than 32 characters (a prompt, a seed, a name as typed, an address) is
   * never kept.
   */
  var FIXED_KEY = /^[a-z][a-z0-9_]{0,31}$/;
  var FIXED_VALUE = /^[a-z0-9][a-z0-9_.+-]{0,31}$/;
  /** The event capturePostHog is handing PostHog's SDK now, and its fields: before_send keeps those alone. */
  var handed = null;

  function capturePostHog(name, fields) {
    if (!POSTHOG_KEY || !active.measure || !effective().measure) return;
    if (!posthogClient) {
      // One page view will be sent on load for the page then visible.
      if (name !== '$pageview' && pendingMeasures.length < 32) pendingMeasures.push([name, fields]);
      return;
    }
    // The SDK runs before_send inside capture, before it returns (posthog-js,
    // packages/browser/src/posthog-core.ts, _captureEvent and _runBeforeSend),
    // so the fields are known to it there and to no other event.
    handed = { name: name, fields: fields && typeof fields === 'object' ? fields : {} };
    try {
      posthogClient.capture(name, fields);
    } catch (error) { /* measurement is optional */ }
    handed = null;
  }

  /** What PostHog keeps of an event's properties: the metrics as numbers, and the fixed fields handed with it. */
  function keptFields(event, props, safe) {
    METRICS.forEach(function (key) {
      if (typeof props[key] === 'number' && Number.isFinite(props[key]) && props[key] >= 0) safe[key] = props[key];
    });
    var given = handed && handed.name === event.event ? handed.fields : {};
    Object.keys(given).forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(safe, key) || METRICS.indexOf(key) !== -1 || !FIXED_KEY.test(key)) return;
      var value = props[key];
      if (typeof value === 'string' && value === given[key] && FIXED_VALUE.test(value)) safe[key] = value;
    });
    return safe;
  }

  function loadPostHog() {
    if (!POSTHOG_KEY || posthogLoading) return;
    posthogLoading = true;
    // The SDK's browser bootstrap reads initialization options from _i.
    var queue = [];
    queue.__SV = 1;
    queue._i = [[POSTHOG_KEY, {
      api_host: 'https://us.i.posthog.com',
      persistence: 'memory',
      person_profiles: 'identified_only',
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_exceptions: false,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      capture_performance: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_external_dependency_loading: true,
      advanced_disable_flags: true,
      request_batching: false,
      before_send: function (event) {
        if (!active.measure || !effective().measure) return null;
        var props = event.properties;
        // token is the project key: the SDK drops an event whose before_send
        // removed it, since ingest refuses one without it (posthog-js,
        // packages/browser/src/posthog-core.ts, _runBeforeSend).
        event.properties = keptFields(event, props, {
          token: props.token,
          distinct_id: props.distinct_id,
          $process_person_profile: false,
          $geoip_disable: true,
          $current_url: location.origin + publicPath,
        });
        return event;
      },
      loaded: function (client) {
        posthogClient = client;
        capturePostHog('$pageview', {});
        var pending = pendingMeasures.splice(0);
        pending.forEach(function (params) { capturePostHog(params[0], params[1]); });
      },
    }, 'posthog']];
    window.posthog = queue;
    inject('https://us-assets.i.posthog.com/static/array.js');
  }

  function loadMeasure() {
    active.measure = true;
    // Google's opt-out flag: while it is true the tag sends nothing
    // (https://developers.google.com/analytics/devguides/collection/ga4/disable-analytics).
    loadPostHog();
    if (!GA_ID) {
      measurePage();
      return;
    }
    window['ga-disable-' + GA_ID] = false;
    if (loaded.measure) {
      gtag('consent', 'update', { analytics_storage: 'granted' });
      measurePage();
      return;
    }
    loaded.measure = true;
    cleanGoogleHits();
    window.gtag = window.gtag || gtag;
    gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
    gtag('js', new Date());
    // set names the public page for every later event on the page, those the
    // tag sends on its own included; config names it for this tag
    // (https://developers.google.com/tag-platform/gtagjs/reference).
    gtag('set', measureContext());
    gtag('config', GA_ID, Object.assign(measureContext(), {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_domain: location.hostname,
    }));
    measurePage();
    inject('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID));
  }

  function withdrawMeasure() {
    active.measure = false;
    pendingMeasures.length = 0;
    // The same flag set: the tag already on this page sends no more hits.
    if (GA_ID) window['ga-disable-' + GA_ID] = true;
    if (loaded.measure) gtag('consent', 'update', { analytics_storage: 'denied' });
    clearCookies(/^(_ga($|_)|_gid$|_gat|ph_)/);
  }

  function clarity() {
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    window.clarity.apply(window, arguments);
  }

  function loadRecord() {
    active.record = true;
    loaded.record = true;
    if (document.body) document.body.setAttribute('data-clarity-mask', 'True');
    clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
    inject('https://www.clarity.ms/tag/' + encodeURIComponent(CLARITY_ID));
  }

  /** Whether this page refuses every request to Clarity's hosts. */
  var clarityBlocked = false;

  function toClarity(url) {
    try {
      return /(^|\.)clarity\.ms$/i.test(new URL(String(url), location.href).hostname);
    } catch (error) {
      return false;
    }
  }

  /**
   * From now on this page sends nothing to Clarity's hosts: fetch rejects,
   * sendBeacon answers false and an XMLHttpRequest is never sent, the ways
   * clarity-js uploads (src/data/upload.ts) and reports (src/core/report.ts).
   * Other requests pass as they were.
   */
  function blockClarity() {
    if (clarityBlocked) return;
    clarityBlocked = true;
    var fetchFirst = window.fetch;
    if (typeof fetchFirst === 'function') {
      window.fetch = function (input) {
        var url = input && typeof input === 'object' && 'url' in input ? input.url : input;
        if (toClarity(url)) return Promise.reject(new TypeError('Recordings are off on this page.'));
        return fetchFirst.apply(window, arguments);
      };
    }
    if (typeof navigator.sendBeacon === 'function') {
      var beaconFirst = navigator.sendBeacon;
      navigator.sendBeacon = function (url) {
        if (toClarity(url)) return false;
        return beaconFirst.apply(navigator, arguments);
      };
    }
    if (typeof XMLHttpRequest === 'function') {
      var openFirst = XMLHttpRequest.prototype.open;
      var sendFirst = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        this.__pccToClarity = toClarity(url);
        return openFirst.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function () {
        if (this.__pccToClarity) return;
        return sendFirst.apply(this, arguments);
      };
    }
  }

  /**
   * Ends Clarity on this page, at once and for the rest of it, without a
   * reload, so nothing typed on the page is lost:
   * - the page first refuses every request to Clarity's hosts
   *   (blockClarity). Clarity's stop call ends a running recording but
   *   sends one last upload as it does (clarity-js src/clarity.ts, stop;
   *   src/data/upload.ts, stop), and that upload is refused with the rest;
   * - then the stop call, queued and dropped when the tag has not run yet;
   * - then window.clarity becomes a function that does nothing, with the
   *   "v" mark clarity-js reads as a Clarity already running, so a tag that
   *   arrives later never starts (src/queue.ts, process).
   * Clarity's consent calls are not used: denying analytics storage stops
   * it and starts it again without cookies (src/data/metadata.ts,
   * consentv2). A later yes starts recordings from the next page.
   */
  function withdrawRecord() {
    active.record = false;
    blockClarity();
    if (loaded.record && typeof window.clarity === 'function') {
      try { window.clarity('stop'); } catch (error) { /* it ends below either way */ }
    }
    var off = function () {};
    off.v = 'off';
    off.t = true;
    window.clarity = off;
    clearCookies(/^(_clck|_clsk)$/);
  }

  var ready = false;
  var countedPath = null;

  /** Counts the current public address once, without its state or referring address. */
  function count() {
    if (missing || !publicPath || location.pathname === countedPath || !ready || !effective().count) return;
    countedPath = location.pathname;
    try {
      window.fetch('/api/event', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ n: 'pageview', u: publicPath }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
      }).catch(function () {});
    } catch (error) { /* no fetch: nothing is counted */ }
  }

  /** Starts what the answer turns on: this page's count, Google Analytics, Clarity. */
  function apply() {
    count();
    var purposes = effective();
    if (!missing && purposes.measure && !active.measure) loadMeasure();
    if (purposes.record && !active.record && !loaded.record && canRecord(new URL(location.href))) loadRecord();
    window.dispatchEvent(new Event('paracosm:consent-applied'));
  }

  // A page of the dashboard that changes its path without a load counts as a page view too.
  function blockOptionalVendors() {
    if (active.measure) withdrawMeasure();
    if (loaded.record) withdrawRecord();
  }

  // While an admin token is held the optional vendors stop. Once it is
  // cleared, the answer the visitor gave runs again where the page allows
  // it: measurement at once; recordings, which end for the rest of a page
  // (withdrawRecord), from the next page.
  function followAdminToken() {
    if (!thirdPartiesAllowed()) blockOptionalVendors();
    else if (ready) apply();
  }

  window.addEventListener('paracosm:admin-token-changed', function (event) {
    operator = event.detail === true;
    followAdminToken();
  });

  var currentPath = location.pathname;
  function onRoute() {
    if (!thirdPartiesAllowed()) blockOptionalVendors();
    else if (active.record && !canRecord(new URL(location.href))) withdrawRecord();
    var pathname = location.pathname;
    if (pathname === currentPath) return;
    currentPath = pathname;
    var canonical = pathname === '/' ? '/'
      : pathname === '/sim' || pathname.startsWith('/sim/') ? '/sim' : null;
    if (!canonical) return;
    publicPath = canonical;
    count();
    if (active.measure) {
      if (GA_ID) gtag('set', measureContext());
      measurePage();
    }
  }

  // A recording tag reads the address directly. Stop it before pushState or
  // replaceState installs private simulation state, and before its popstate listener.
  if (simDocument || publicPath === '/') {
    ['pushState', 'replaceState'].forEach(function (method) {
      var original = history[method];
      history[method] = function (state, unused, url) {
        if (url != null) {
          var next = new URL(url, location.href);
          if (!thirdPartiesAllowed(next)) blockOptionalVendors();
          else if (active.record && !canRecord(next)) withdrawRecord();
        }
        var result = original.apply(this, arguments);
        onRoute();
        return result;
      };
    });
    window.addEventListener('popstate', onRoute, { capture: true });
  }

  // ------------------------------------------------------------------ bar

  var bar = null;
  var rowsNode = null;
  var noteNode = null;
  var chooseKey = null;
  var opener = null;
  var switches = {};

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function key(text, onClick) {
    var button = element('button', 'pcc-key', text);
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  function setSwitch(button, on) {
    button.setAttribute('aria-checked', on ? 'true' : 'false');
  }

  /** After a key saves: the bar closes, or, when the answer could not be stored, stays and says so. */
  function answered(saved) {
    if (saved) {
      noteNode.hidden = true;
      close();
      return;
    }
    noteNode.hidden = false;
    showRows(false);
    bar.hidden = false;
  }

  /*
   * The bar's order on the page is its order on screen: the choices (when
   * open) on top, then the words, then the three keys.
   */
  function build() {
    bar = element('div', 'pcc');
    bar.id = 'pcc';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', WORDS.region);
    bar.hidden = true;

    var inner = element('div', 'pcc-inner');

    rowsNode = element('div', 'pcc-rows');
    rowsNode.id = 'pcc-rows';
    rowsNode.setAttribute('role', 'region');
    rowsNode.setAttribute('aria-label', WORDS.choices);
    rowsNode.hidden = true;
    WORDS.rows.forEach(function (row) {
      var line = element('div', 'pcc-row');
      var text = element('div', 'pcc-row-text');
      var name = element('span', 'pcc-name', row.name);
      name.id = 'pcc-name-' + row.id;
      if (row.vendor) {
        name.appendChild(document.createTextNode(' '));
        name.appendChild(element('span', 'pcc-vendor', row.vendor));
      }
      var detail = element('span', 'pcc-detail', row.text);
      detail.id = 'pcc-detail-' + row.id;
      text.appendChild(name);
      text.appendChild(detail);
      line.appendChild(text);
      if (row.id === 'necessary') {
        line.appendChild(element('span', 'pcc-always', WORDS.alwaysOn));
      } else {
        var toggle = element('button', 'pcc-switch');
        toggle.type = 'button';
        toggle.setAttribute('role', 'switch');
        toggle.setAttribute('aria-labelledby', name.id);
        toggle.setAttribute('aria-describedby', detail.id);
        toggle.appendChild(element('span', 'pcc-knob'));
        toggle.addEventListener('click', function () {
          if (toggle.disabled) return;
          setSwitch(toggle, toggle.getAttribute('aria-checked') !== 'true');
        });
        switches[row.id] = toggle;
        line.appendChild(toggle);
      }
      rowsNode.appendChild(line);
    });
    var saveKey = element('button', 'pcc-save', WORDS.save);
    saveKey.type = 'button';
    saveKey.addEventListener('click', function () {
      answered(save({
        count: switches.count ? switches.count.getAttribute('aria-checked') === 'true' : false,
        measure: switches.measure ? switches.measure.getAttribute('aria-checked') === 'true' : false,
        record: switches.record ? switches.record.getAttribute('aria-checked') === 'true' : false,
      }));
    });
    rowsNode.appendChild(saveKey);
    inner.appendChild(rowsNode);

    var words = element('div', 'pcc-words');
    var lead = element('p', 'pcc-lead', WORDS.lead);
    lead.appendChild(document.createTextNode(' '));
    var privacy = element('a', 'pcc-link', WORDS.privacy);
    // The Privacy page's part on the four tools and the choices.
    privacy.href = '/privacy#analytics';
    lead.appendChild(privacy);
    words.appendChild(lead);
    noteNode = element('p', 'pcc-note', WORDS.notSaved);
    noteNode.setAttribute('role', 'status');
    noteNode.hidden = true;
    words.appendChild(noteNode);
    inner.appendChild(words);

    var keys = element('div', 'pcc-keys');
    keys.appendChild(key(WORDS.reject, function () {
      answered(save({ count: false, measure: false, record: false }));
    }));
    chooseKey = key(WORDS.choose, function () {
      var open = rowsNode.hidden;
      showRows(open);
      if (open) focusChoices();
    });
    chooseKey.setAttribute('aria-expanded', 'false');
    chooseKey.setAttribute('aria-controls', rowsNode.id);
    keys.appendChild(chooseKey);
    keys.appendChild(key(WORDS.accept, function () {
      answered(save({ count: true, measure: true, record: true }));
    }));
    inner.appendChild(keys);
    bar.appendChild(inner);
    document.body.appendChild(bar);
  }

  function syncSwitches() {
    var purposes = effective();
    Object.keys(switches).forEach(function (id) {
      setSwitch(switches[id], purposes[id]);
    });
  }

  function showRows(open) {
    if (open) syncSwitches();
    rowsNode.hidden = !open;
    if (chooseKey) chooseKey.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  /** Moves focus to the first switch of the open choices; the bar scrolls it into view. */
  function focusChoices() {
    var first = rowsNode.querySelector('.pcc-switch') || bar.querySelector('.pcc-key');
    if (first) first.focus();
  }

  function show(withRows) {
    if (!bar) build();
    showRows(withRows);
    bar.hidden = false;
  }

  function close() {
    if (!bar) return;
    bar.hidden = true;
    showRows(false);
    if (opener && document.contains(opener)) opener.focus();
    opener = null;
  }

  function reopen(from) {
    opener = from;
    show(true);
    focusChoices();
  }

  // Under a privacy signal the footers' control explains it: a short note
  // with one key, never the bar, since nothing optional can run.
  var signalNode = null;

  function showSignal(from) {
    if (!signalNode) {
      signalNode = element('div', 'pcc pcc-signal-note');
      signalNode.id = 'pcc-signal';
      signalNode.setAttribute('role', 'dialog');
      signalNode.setAttribute('aria-label', WORDS.signalTitle);
      var inner = element('div', 'pcc-inner');
      var words = element('div', 'pcc-words');
      words.appendChild(element('p', 'pcc-lead', WORDS.signal));
      inner.appendChild(words);
      var keys = element('div', 'pcc-keys');
      keys.appendChild(key(WORDS.close, closeSignal));
      inner.appendChild(keys);
      signalNode.appendChild(inner);
      document.body.appendChild(signalNode);
    }
    opener = from;
    signalNode.hidden = false;
    signalNode.querySelector('.pcc-key').focus();
  }

  function closeSignal() {
    if (!signalNode || signalNode.hidden) return;
    signalNode.hidden = true;
    if (opener && document.contains(opener)) opener.focus();
    opener = null;
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    var control = target && target.closest ? target.closest('[data-consent-open]') : null;
    if (!control || !ready) {
      if (signalNode && !signalNode.hidden && !signalNode.contains(target)) closeSignal();
      return;
    }
    event.preventDefault();
    if (signal) {
      if (signalNode && !signalNode.hidden && opener === control) closeSignal();
      else showSignal(control);
      return;
    }
    if (bar && !bar.hidden && opener === control) close();
    else reopen(control);
  });

  // Another tab of this browser saved an answer: this page follows it at
  // once, stopping what it turned off and loading what it turned on.
  window.addEventListener('storage', function (event) {
    if (event.key === 'paracosm:adminToken') {
      followAdminToken();
      return;
    }
    if (!ready || (event.key !== STORE_KEY && event.key !== IGNORE_KEY && event.key !== null)) return;
    if (event.key !== IGNORE_KEY) {
      pageWins = false;
      pageAnswer = null;
    }
    var purposes = effective();
    if (active.measure && !purposes.measure) withdrawMeasure();
    if (loaded.record && !purposes.record) withdrawRecord();
    apply();
    if (bar && !bar.hidden && readAnswer() && !rowsNode.hidden) syncSwitches();
    else if (bar && !bar.hidden && readAnswer() && !opener) close();
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    if (signalNode && !signalNode.hidden) {
      closeSignal();
      return;
    }
    if (!bar || bar.hidden) return;
    if (readAnswer()) {
      close();
      return;
    }
    // No answer yet: Escape folds the choices back to the first layer, whose keys give one.
    if (!rowsNode.hidden) {
      showRows(false);
      if (chooseKey) chooseKey.focus();
    }
  });

  function start() {
    if (ready) return;
    ready = true;
    var controls = document.querySelectorAll('[data-consent-open][hidden]');
    for (var i = 0; i < controls.length; i++) controls[i].hidden = false;
    apply();
    if (!signal && !readAnswer()) show(false);
    window.dispatchEvent(new Event('paracosm:consent-ready'));
  }

  digestWords().then(function (hash) {
    wordsHash = hash;
    exposed.hash = hash;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  });
})();
