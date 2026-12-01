/**
 * Quickstart seed picker: paste text, URL, or PDF upload. Emits the
 * resolved seed text via `onSeedReady` when the user confirms. The
 * parent orchestrator handles compile + run dispatch.
 *
 * @module paracosm/dashboard/quickstart/SeedInput
 */
import { useState, useRef, useCallback, useEffect } from 'react';
import { validateSeedText, validateSeedUrl } from './QuickstartView.helpers';
import { extractPdfText } from './pdf-extract';
import { ViewAsCodePanel } from './ViewAsCodePanel';
import { LoadedScenarioCTA } from './LoadedScenarioCTA';
import { ScenarioCatalogGrid } from './ScenarioCatalogGrid';
import { QUICKSTART_TEMPLATES } from './quickstart-templates';
import { estimateQuickstartCostUSD } from './SeedInput.helpers';
import type { Payer } from './first-screen/effectiveLaunch';
import { createSettingsKeyHref } from '../../tab-routing';
import { ADD_KEY_IN_SETTINGS, GENERATE_AND_RUN, atLimitAfter, atLimitReset } from './first-screen/words';
import styles from './SeedInput.module.scss';

export interface SeedInputProps {
  onSeedReady: (payload: { seedText: string; sourceUrl?: string; domainHint?: string; actorCount?: number }) => Promise<string | undefined>;
  /** Optional: fires when the user clicks the LoadedScenarioCTA's run
   *  button. Parent decides whether to fast-path through `/setup`
   *  (presets present) or route through actor-generation. When omitted
   *  the CTA does not render — preserves existing tests for callers
   *  that don't surface a loaded scenario. */
  onLoadedScenarioRunStart?: (actorCount: number) => void;
  /** Optional: fires when the user clicks Run on a card in the
   *  ScenarioCatalogGrid. Parent calls /scenario/switch on the picked
   *  id and routes through the same launch path the CTA uses. When
   *  omitted the catalog is hidden, same gate as the CTA. */
  onCatalogRunStart?: (scenarioId: string, actorCount: number) => void;
  disabled?: boolean;
  /**
   * 'pasteOnly' is the Run tab's Write your own scenario under the first
   * screen: the paste form alone, with no loaded-scenario card, no catalog
   * and no divider, its words held to the first screen's figures.
   */
  variant?: 'full' | 'pasteOnly';
  /**
   * Whose keys a run uses. On the host's keys the run is a pair: no Actors
   * slider, no dollar figure, and the key reads Generate and run.
   */
  payer?: Payer;
  /**
   * How many leaders the server runs at once on the default profile
   * (`batch.maxConcurrency` from GET /admin-config). The time estimate
   * counts batches of this size, 8 when the server does not say.
   */
  batch?: number;
  /**
   * No free run is left today on the host's keys: the at-limit sentences
   * stand above the key, with the reset time when the server said it, and
   * the key asks the server for nothing.
   */
  atLimit?: { resetTime?: string } | null;
  /** The draft, when the page holds it: the first screen reads it to hold Start while a draft waits. */
  seedText?: string;
  onSeedTextChange?: (text: string) => void;
  /**
   * The link the draft was read from, when the page holds it with the draft,
   * so a kept draft keeps its link: its compile names that link.
   */
  sourceUrl?: string;
  onSourceUrlChange?: (url: string | undefined) => void;
  /** Hands the page a function that brings the draft into view and focuses it. */
  registerGoToDraft?: (go: () => void) => void;
  /**
   * True while another run is starting on this screen (Start was pressed and
   * the server has not answered): the draft cannot be changed or sent, so one
   * press starts one run. The form keeps its look, since the wait is short.
   */
  locked?: boolean;
}

type Tab = 'paste' | 'url' | 'pdf';

/**
 * Read the `?prompt=` query param off the current URL, if any. Lets the
 * marketing landing page hand off a sample question into Quickstart's
 * paste tab without an extra navigation step. Returns '' off the
 * happy path so the regular empty-state still renders.
 */
export function readPromptFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = new URLSearchParams(window.location.search).get('prompt');
    return raw ? raw.trim() : '';
  } catch {
    return '';
  }
}

export function SeedInput({
  onSeedReady,
  onLoadedScenarioRunStart,
  onCatalogRunStart,
  disabled = false,
  variant = 'full',
  payer,
  batch,
  atLimit = null,
  seedText: heldText,
  onSeedTextChange,
  sourceUrl: heldSourceUrl,
  onSourceUrlChange,
  registerGoToDraft,
  locked = false,
}: SeedInputProps) {
  const pasteOnly = variant === 'pasteOnly';
  // A run on the host's keys is a pair, and its cost is the host's.
  const hostPaid = payer === 'host';
  const limited = hostPaid && atLimit !== null;
  const [tab, setTab] = useState<Tab>('paste');
  const [ownText, setOwnText] = useState(readPromptFromUrl);
  // The page holds the draft when it passes one; otherwise this form does.
  const seedText = heldText ?? ownText;
  const setSeedText = onSeedTextChange ?? setOwnText;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [focusDraft, setFocusDraft] = useState(0);
  useEffect(() => {
    registerGoToDraft?.(() => {
      setTab('paste');
      setFocusDraft((n) => n + 1);
    });
  }, [registerGoToDraft]);
  useEffect(() => {
    if (focusDraft === 0) return;
    const field = textareaRef.current;
    if (!field) return;
    field.focus();
    field.scrollIntoView({ block: 'center' });
  }, [focusDraft]);
  const [urlInput, setUrlInput] = useState('');
  // The page holds the draft's link with the draft when it passes one; otherwise this form does.
  const [ownSourceUrl, setOwnSourceUrl] = useState<string | undefined>(undefined);
  const sourceUrl = onSourceUrlChange ? heldSourceUrl : ownSourceUrl;
  const setSourceUrl = onSourceUrlChange ?? setOwnSourceUrl;
  // An input over the whole brief (a paste, a drop or a key with all of it
  // selected) starts a new brief: the link the old one was read from goes,
  // so its compile is not read from that page. An edit inside the brief keeps it.
  useEffect(() => {
    const field = textareaRef.current;
    if (!field) return undefined;
    const replacesBrief = (event: Event) => {
      if (!(event as InputEvent).inputType.startsWith('insert')) return;
      if (field.value !== '' && field.selectionStart === 0 && field.selectionEnd === field.value.length) setSourceUrl(undefined);
    };
    field.addEventListener('beforeinput', replacesBrief);
    return () => field.removeEventListener('beforeinput', replacesBrief);
  }, [tab, setSourceUrl]);
  const [domainHint, setDomainHint] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  // Actor count: how many parallel actors run against this scenario.
  // Default 2: this dashboard is built around the side-by-side 2-actor
  // comparison surface (TurnGrid, DivergenceRail, ActorBar). 3+ actors
  // run cleanly through the API + CLI but the visual story collapses
  // here.
  // Cap 300 mirrors GenerateLeadersSchema (raised from 50 once the
  // batch runner gained real concurrency limiting via
  // economics.batch.maxConcurrency). A hosted demo actor cost 0.29 to
  // 1.05 USD in the pairs measured on 30 October and 1 November 2026;
  // the cost preview surfaces the running total below the slider.
  const [actorCount, setActorCount] = useState(2);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const submit = useCallback(async () => {
    // Another run is starting on this screen: this form starts no second one.
    if (locked) return;
    // No free run is left on the host's keys: the sentences above the key say so, and nothing is sent.
    if (limited) return;
    const trimmedSeed = seedText.trim();
    const validation = validateSeedText(trimmedSeed);
    if (!validation.ok) {
      setError(
        validation.reason === 'too-short' ? 'Paste at least 200 characters of source material.' :
        validation.reason === 'too-long' ? 'Source material exceeds 50 000 characters.' :
        'Source material is empty.',
      );
      return;
    }
    setError(null);
    const refusal = await onSeedReady({
      seedText: trimmedSeed,
      sourceUrl,
      domainHint: domainHint.trim() || undefined,
      actorCount: hostPaid ? 2 : actorCount,
    });
    if (refusal) setError(refusal);
  }, [seedText, sourceUrl, domainHint, actorCount, onSeedReady, limited, hostPaid, locked]);

  const fetchUrl = useCallback(async () => {
    const validation = validateSeedUrl(urlInput);
    if (!validation.ok) { setError(validation.error); return; }
    setFetching(true);
    setError(null);
    try {
      const res = await fetch('/api/quickstart/fetch-seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: validation.url.toString() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({} as { error?: string }));
        setError(body.error ?? `Fetch failed: HTTP ${res.status}`);
        return;
      }
      const data = await res.json() as { text: string; sourceUrl?: string; truncated?: boolean };
      setSeedText(data.text);
      setSourceUrl(data.sourceUrl ?? validation.url.toString());
      setTab('paste');
    } catch (err) {
      // Network-level failures (DNS, CORS, TLS) reach this branch.
      // Server-supplied error messages went through the body.error
      // path above, so anything here is a transport problem.
      const raw = (err as Error)?.message ?? String(err);
      const msg = /Failed to fetch|NetworkError|ERR_/i.test(raw)
        ? "Couldn't reach the server. Check your connection and try again."
        : `URL fetch failed: ${raw}`;
      setError(msg);
    } finally {
      setFetching(false);
    }
  }, [urlInput, setSeedText, setSourceUrl]);

  const handlePdfUpload = useCallback(async (file: File) => {
    const MAX_PDF_BYTES = 10 * 1024 * 1024;
    if (file.size > MAX_PDF_BYTES) {
      setError('PDF exceeds 10 MB limit.');
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError(`File is not a PDF: ${file.name}`);
      return;
    }
    setFetching(true);
    setError(null);
    try {
      const { text, truncated } = await extractPdfText(file);
      setSeedText(truncated ? `${text}\n\n[Truncated to first 50 KB.]` : text);
      setSourceUrl(undefined);
      setTab('paste');
    } catch (err) {
      // Map pdf.js exceptions to actionable copy. The raw stringified
      // exception (e.g. 'InvalidPDFException: Invalid PDF structure'
      // or 'Setting up fake worker failed') reads as failure-by-bug
      // even when the cause is just "this is a scanned PDF" or "the
      // file is corrupted". Surface the recovery action instead.
      const code = (err as Error & { code?: string })?.code;
      const raw = String((err as Error)?.message ?? err);
      let msg: string;
      if (code === 'PDF_NO_TEXT') {
        msg = 'No text found in this PDF. It looks like a scanned image — try a text-based PDF, or paste the content into WRITE.';
      } else if (/InvalidPDFException|invalid pdf|corrupt/i.test(raw)) {
        msg = 'This PDF appears to be corrupted or password-protected. Try a different file or paste the text directly.';
      } else if (/worker|GlobalWorkerOptions/i.test(raw)) {
        msg = `Couldn't load the PDF parser (${raw}). Try a different file, or paste the text into WRITE.`;
      } else {
        msg = `Couldn't read this PDF (${raw}). Try paste-text or a different file.`;
      }
      setError(msg);
    } finally {
      setFetching(false);
    }
  }, [setSeedText, setSourceUrl]);

  // Tab id stays 'paste' for backward compat with existing telemetry
  // and tests; the visible label is "WRITE" so the textarea reads as
  // an invitation to type, not just paste. Multiple users called this
  // out as confusing — "Paste" implied the only valid input was
  // pre-existing text from a clipboard.
  const TAB_LABELS: Record<Tab, string> = { paste: 'WRITE', url: 'URL', pdf: 'PDF' };
  // True once the textarea (or a fetched URL / extracted PDF) has
  // enough content that submitting it would actually compile a new
  // scenario. We use this to demote the loaded-scenario CTA so the
  // user does not click it and silently discard the seed they just
  // typed — the bug we kept seeing where someone pasted a hurricane
  // scenario, hit the orange button, and watched the previously
  // active AI-lab scenario run instead.
  const hasPendingSeed = seedText.trim().length >= 200;
  // A draft under 200 characters holds the key: the line beside it says how many more it needs.
  const seedShort = !limited && seedText.trim().length > 0 ? Math.max(0, 200 - seedText.trim().length) : 0;

  return (
    <div className={pasteOnly ? `${styles.seedInput} ${styles.pasteOnly}` : styles.seedInput}>
      {!pasteOnly && onLoadedScenarioRunStart && (
        <>
          {hasPendingSeed && (
            <p className={styles.pendingSeedNotice} role="status" aria-live="polite">
              You have draft seed text below. Submit it to compile a new scenario, or clear it to run the loaded one.
            </p>
          )}
          <LoadedScenarioCTA
            onRunStart={onLoadedScenarioRunStart}
            disabled={disabled || fetching || hasPendingSeed}
          />
          {/* Catalog grid sits between the loaded-scenario CTA and the
              seed paste form so users browsing the catalog flow
              naturally from "load the active one" → "browse
              alternatives" → "compile a brand new one." Hides itself
              when the catalog has fewer than 2 entries to avoid
              one-card chrome on a fresh-install single-builtin
              install. */}
          {onCatalogRunStart && (
            <ScenarioCatalogGrid
              onRunScenario={onCatalogRunStart}
              disabled={disabled || fetching || hasPendingSeed}
            />
          )}
          <div className={styles.dividerWrap}>
            <span className={styles.dividerLine} aria-hidden="true" />
            <span>or paste a new scenario</span>
            <span className={styles.dividerLine} aria-hidden="true" />
          </div>
        </>
      )}
      <label className={styles.templatePicker}>
        <span className={styles.templatePickerLabel}>Try a template</span>
        <select
          className={styles.templatePickerSelect}
          value=""
          disabled={disabled}
          onChange={(e) => {
            const id = e.target.value;
            if (!id) return;
            const template = QUICKSTART_TEMPLATES.find(t => t.id === id);
            if (!template) return;
            setTab('paste');
            setSeedText(template.seedText);
            // The template's words are read from no link: a link kept from an earlier fetch goes with the words it came with.
            setSourceUrl(undefined);
            setError(null);
            // Reset to placeholder so the same template can be picked
            // again later (replacing the textarea content) without the
            // select getting stuck on a previously-resolved value.
            e.target.value = '';
          }}
        >
          <option value="">Pick a sample scenario…</option>
          {QUICKSTART_TEMPLATES.map(t => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      </label>
      <div className={styles.tabs} role="tablist">
        {(['paste', 'url', 'pdf'] as Tab[]).map(t => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`${styles.tab} ${tab === t ? styles.tabActive : ''}`}
            onClick={() => { setTab(t); setError(null); }}
            disabled={disabled}
            type="button"
          >
            {TAB_LABELS[t]}
          </button>
        ))}
      </div>

      {tab === 'paste' && (
        <textarea
          ref={textareaRef}
          id="quickstart-seed-field"
          data-quickstart-seed
          className={styles.textarea}
          placeholder="Type or paste a brief, article, meeting notes, or any domain-specific source material (at least 200 characters)."
          value={seedText}
          onChange={e => setSeedText(e.target.value)}
          rows={6}
          disabled={disabled}
          readOnly={locked}
          aria-disabled={locked ? 'true' : undefined}
        />
      )}

      {tab === 'url' && (
        <div className={styles.urlRow}>
          <input
            type="url"
            className={styles.input}
            placeholder="https://example.com/article"
            value={urlInput}
            onChange={e => setUrlInput(e.target.value)}
            disabled={disabled || fetching}
          />
          <button
            type="button"
            className={styles.fetchButton}
            onClick={fetchUrl}
            disabled={disabled || fetching || !urlInput}
          >
            {fetching ? 'Fetching...' : 'Fetch'}
          </button>
        </div>
      )}

      {tab === 'pdf' && (
        <div
          className={styles.dropZone}
          // The dashboard shell installs a window-level drop handler
          // (useDashboardDropZone) that auto-loads a dropped .json save
          // file from anywhere on the page and rejects everything else
          // with "Only .json simulation files supported." That handler
          // bails out when its hit-test lands inside an element marked
          // with this data attribute, so the PDF tab's local drop zone
          // wins for PDF drops without losing the global json-drop UX.
          data-paracosm-local-dropzone="pdf"
          onClick={() => { if (!disabled) fileInputRef.current?.click(); }}
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            if (disabled) return;
            const file = e.dataTransfer.files[0];
            if (file) handlePdfUpload(file);
          }}
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          onKeyDown={e => {
            if (disabled) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) handlePdfUpload(file);
            }}
            hidden
          />
          {fetching ? 'Extracting text...' : 'Drop a PDF or click to upload (max 10 MB, first 50 KB of text used)'}
        </div>
      )}

      <div className={styles.hint}>
        <label htmlFor="quickstart-domain-hint">Domain hint (optional)</label>
        <input
          id="quickstart-domain-hint"
          className={styles.input}
          type="text"
          placeholder='e.g., "clinical trial decision" or "startup growth"'
          value={domainHint}
          onChange={e => setDomainHint(e.target.value)}
          maxLength={80}
          disabled={disabled}
        />
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      <div className={styles.charCount}>
        {seedText.length.toLocaleString()} / 50,000 characters
      </div>

      {!hostPaid && (
      <div className={styles.actorCountRow}>
        <label htmlFor="quickstart-actor-count" className={styles.actorCountLabel}>
          Actors: <strong>{actorCount}</strong>
        </label>
        <input
          id="quickstart-actor-count"
          type="range"
          min={2}
          max={300}
          value={actorCount}
          onChange={(e) => setActorCount(parseInt(e.target.value, 10))}
          disabled={disabled}
          className={styles.actorCountSlider}
          aria-label="Number of parallel actors to run"
        />
        <span className={styles.actorCountPreview} aria-live="polite">
          ~${estimateQuickstartCostUSD(actorCount).toFixed(2)} · {wallTimeEstimate(actorCount, batch)}
        </span>
      </div>
      )}

      <ViewAsCodePanel
        seedText={seedText}
        domainHint={domainHint}
        sourceUrl={sourceUrl}
        actorCount={actorCount}
        disabled={disabled}
      />

      {limited && (
        <div className={styles.atLimit} data-testid="paste-at-limit">
          <p>{atLimitReset(atLimit?.resetTime)}</p>
          <p>{atLimitAfter(false)}</p>
          <a className={styles.settingsLink} href={settingsHref()}>{ADD_KEY_IN_SETTINGS}</a>
        </div>
      )}

      {seedShort > 0 && (
        <p className={styles.minNote} id="quickstart-seed-min" data-testid="seed-min-note">
          {seedMinNote(seedShort)}
        </p>
      )}

      <button
        type="button"
        className={styles.runButton}
        onClick={submit}
        disabled={!limited && (disabled || seedText.trim().length < 200)}
        aria-disabled={limited ? 'true' : undefined}
        aria-describedby={seedShort > 0 ? 'quickstart-seed-min' : undefined}
      >
        {hostPaid
          ? GENERATE_AND_RUN
          : <>Generate + Run {actorCount} {actorCount === 1 ? 'Actor' : 'Actors'} (~${estimateQuickstartCostUSD(actorCount).toFixed(2)})</>}
      </button>
    </div>
  );
}

/** The line beside the paste form's key while the draft is short of the 200 characters a compile takes. */
export function seedMinNote(short: number): string {
  return `Write ${short} more ${short === 1 ? 'character' : 'characters'}: the demo compiles a brief of 200 or more.`;
}

/** Settings' API key field, where a visitor adds the key that runs past the day's free runs. */
function settingsHref(): string {
  if (typeof window === 'undefined') return '?tab=settings&focus=api-key';
  return createSettingsKeyHref(window.location.href);
}

/** Rough wall-time estimate for the cost-preview tile. The batch
 *  runner keeps `batchSize` leaders in flight at once (the server's
 *  default, 8 on the balanced profile), so this models batches of that
 *  size landing one after another. Compile/ground/actor-gen baseline
 *  holds at ~2 min. Returns a "X-Y min" range padded to a 1.5x ceiling. */
function wallTimeEstimate(count: number, batchSize = 8): string {
  if (count <= 0) return '—';
  const baselineMin = 2;
  const perBatchMin = 5;
  // A pair runs both leaders at once (runPairSimulations), whatever the batch size.
  const batches = count <= 2 ? 1 : Math.max(1, Math.ceil(count / batchSize));
  const lo = baselineMin + perBatchMin * batches;
  const hi = Math.ceil(lo * 1.5);
  return `${lo}–${hi} min`;
}
