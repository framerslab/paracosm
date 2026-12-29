import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { computeGameState } from '../../hooks/useGameState';
import type { SimEvent } from '../../hooks/useSSE';
import { arrivalAt, arrivedBy, sourceHost, spokenLine, STRIP_LINES, stripPicks, traceLines, traceTotals, verdictWords, type SourceLine, type DecisionLine, type ToolLine } from './trace';

/** The hosted demo's example run, as the end-to-end spec plays it. */
const events = gunzipSync(readFileSync(new URL('../../../../../tests-e2e/fixtures/example-run.jsonl.gz', import.meta.url)))
  .toString('utf8').trim().split('\n').flatMap((line): SimEvent[] => {
    const [event, data] = JSON.parse(line) as [string, SimEvent & Record<string, unknown>];
    if (event === 'sim') return [data];
    return event === 'status' ? [{ type: 'status', leader: '', data } as unknown as SimEvent] : [];
  });
const lines = traceLines(computeGameState(events, true));
const tools = lines.filter((line): line is ToolLine => line.kind === 'tool');

describe('traceLines', () => {
  it('lists every forge, every decision and each source once a turn for a leader', () => {
    assert.equal(tools.length, 21);
    assert.equal(lines.filter(line => line.kind === 'decision').length, 12);
    const sources = lines.filter((line): line is SourceLine => line.kind === 'source');
    const keys = sources.map(line => `${line.place}|${line.turn}|${line.url}`);
    assert.equal(new Set(keys).size, keys.length);
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(turn => sources.filter(line => line.turn === turn).length), [14, 7, 10, 11, 9, 9]);
  });

  it('stands turn by turn, and within a turn in the order the run recorded', () => {
    for (let i = 1; i < lines.length; i += 1) {
      const [a, b] = [lines[i - 1], lines[i]];
      assert.ok(a.turn < b.turn || a.turn === b.turn && a.order <= b.order, `${a.id} stands before ${b.id}`);
    }
    const turn2 = lines.filter(line => line.turn === 2);
    assert.equal(turn2[0].kind, 'tool');
    assert.equal(turn2.at(-1)?.kind, 'decision');
  });

  it('names each line once, the same each time the run is read', () => {
    assert.equal(new Set(lines.map(line => line.id)).size, lines.length);
    assert.deepEqual(traceLines(computeGameState(events, false)).map(line => line.id), lines.map(line => line.id));
  });

  it("carries a tool's fields and its judge's verdict", () => {
    const tool = tools.find(line => line.turn === 2 && line.place === 0 && line.name === 'perchlorate_water_risk_score');
    assert.ok(tool);
    assert.equal(tool.department, 'medical');
    assert.equal(verdictWords(tool), 'Judge approved 0.98');
    assert.deepEqual(tool.inputFields, ['perchlorate_mg_per_l', 'daily_water_liters', 'exposure_days', 'sensitive_population_fraction']);
    assert.deepEqual(tool.outputFields, ['risk_score', 'tier']);
    assert.equal(spokenLine(tool), 'Tool, Aria Chen, Medical: perchlorate_water_risk_score. Judge approved 0.98.');
    // Its forge_attempt event names its attempt in the tool's record.
    assert.match(tool.eventId, /^\d+-forge_attempt$/);
    assert.ok(tools.every(line => line.eventId !== ''));
  });

  it('tells a forge no judge scored from one the judge turned down', () => {
    const ended = (more: Record<string, unknown>) => {
      const forge = { type: 'forge_attempt', leader: 'Aria Chen', data: { turn: 1, time: 2035, eventIndex: 0, department: 'medical', name: 'dose', approved: false, confidence: 0, ...more } };
      const [line] = traceLines(computeGameState([forge] as unknown as SimEvent[], true)).filter((one): one is ToolLine => one.kind === 'tool');
      return verdictWords(line);
    };
    assert.equal(ended({ forgeOutcome: 'refused', stage: 'host_refused' }), 'Refused');
    assert.equal(ended({ forgeOutcome: 'failed', stage: 'thrown' }), 'Failed');
    assert.equal(ended({ forgeOutcome: 'rejected', stage: 'judge_rejected', confidence: 0.41 }), 'Rejected 0.41');
    assert.equal(ended({ confidence: 0.41 }), 'Rejected 0.41', 'a run saved before traces does not say');
  });

  it('says what came of each decision and why the leader took it', () => {
    const decisions = lines.filter((line): line is DecisionLine => line.kind === 'decision');
    assert.deepEqual(decisions.filter(line => line.turn === 2).map(line => [line.place, line.outcome]).sort(), [[0, 'risky_failure'], [1, 'conservative_failure']]);
    assert.ok(decisions.every(line => line.rationale.length > 0 && line.outcome !== ''));
  });

  it('keeps every claim an address was cited for, without saying one twice', () => {
    const eclss = lines.find((line): line is SourceLine => line.kind === 'source' && line.turn === 2 && line.place === 0 && line.url.includes('eclss'));
    assert.ok(eclss);
    assert.ok(eclss.also.length >= 1);
    const said = [eclss.text, ...eclss.also].map(claim => claim.replace(/\.$/, ''));
    assert.equal(new Set(said).size, said.length);
  });

  it('keeps a cited address that is no web address as words, with no link', () => {
    const at = events.findIndex(event => event.type === 'specialist_done' && Array.isArray(event.data?.citationList) && (event.data?.citationList as unknown[]).length > 0);
    const report = events[at];
    const [first, ...rest] = report.data!.citationList as Array<{ text: string; url: string }>;
    const changed = [...events];
    changed[at] = { ...report, data: { ...report.data, citationList: [{ ...first, url: 'javascript:alert(1)' }, ...rest] } };
    const read = traceLines(computeGameState(changed, true)).filter((line): line is SourceLine => line.kind === 'source');
    const kept = read.find(line => line.text === first.text || line.also.includes(first.text));
    assert.ok(kept, 'the claim is still a line');
    assert.ok(read.every(line => line.url === '' || /^https?:\/\//.test(line.url)), 'no line links to anything but the web');
  });

  it('reads the new tools of a run recorded before forges were events of their own', () => {
    const older = events.filter(event => event.type !== 'forge_attempt');
    const read = traceLines(computeGameState(older, true)).filter((line): line is ToolLine => line.kind === 'tool');
    assert.ok(read.length > 0);
    assert.ok(read.every(line => tools.some(tool => tool.name === line.name && tool.turn === line.turn && tool.place === line.place)));
    assert.ok(read.every(line => line.eventId === ''), 'a report names no attempt');
  });

  it('counts the run for its head', () => {
    const totals = traceTotals(lines);
    assert.equal(totals.tools, 21);
    assert.equal(totals.rejected, 0);
    assert.ok(totals.sources > 10);
  });

  it('is empty for a run that cited and forged nothing', () => {
    assert.deepEqual(traceLines(computeGameState([], false)), []);
  });
});

describe('a turn’s arrivals', () => {
  it('spreads its lines over the hold, one after another, and leaves a beat after the last', () => {
    const hold = 6_000;
    const times = Array.from({ length: 15 }, (_, index) => arrivalAt(index, 15, hold));
    for (let i = 1; i < times.length; i += 1) assert.ok(times[i] - times[i - 1] >= 250, `line ${i} comes ${times[i] - times[i - 1]} ms after the one before`);
    assert.ok(times[0] < 500);
    assert.ok(hold - times[14] >= 1_000);
    assert.equal(arrivedBy(0, 15, hold), 0);
    assert.equal(arrivedBy(times[6], 15, hold), 7);
    assert.equal(arrivedBy(hold, 15, hold), 15);
    assert.equal(arrivedBy(hold, 0, hold), 0);
    assert.equal(arrivedBy(hold, 1, hold), 1);
  });
});

describe('the strip a phone shows of a turn', () => {
  const ofTurn = (turn: number) => lines.filter(line => line.turn === turn);
  const kinds = (picked: ReturnType<typeof stripPicks>) => picked.map(line => line.kind);

  it('takes both decisions and one tool, in the order the run recorded them', () => {
    for (const turn of [1, 2, 3, 4, 5]) {
      const picked = stripPicks(ofTurn(turn));
      assert.deepEqual(kinds(picked).sort(), ['decision', 'decision', 'tool'], `turn ${turn}`);
      assert.deepEqual(picked, ofTurn(turn).filter(line => picked.includes(line)));
    }
  });

  it('gives the places decisions and tools leave to sources', () => {
    assert.deepEqual(kinds(stripPicks(ofTurn(6))).sort(), ['decision', 'decision', 'source']);
    const sources = ofTurn(1).filter(line => line.kind === 'source');
    assert.equal(stripPicks(sources).length, STRIP_LINES);
    assert.deepEqual(stripPicks([]), []);
  });

  it('counts the lines it has shown, so a line a live run records later takes a place still free', () => {
    const [tool, source] = [ofTurn(2).find(line => line.kind === 'tool')!, ofTurn(2).find(line => line.kind === 'source')!];
    assert.deepEqual(kinds(stripPicks(ofTurn(2), [source.id])).sort(), ['decision', 'tool'], 'a source shown first leaves two places: a tool has one of them');
    assert.deepEqual(kinds(stripPicks(ofTurn(2), [tool.id])), ['decision', 'decision']);
    assert.deepEqual(stripPicks(ofTurn(2), stripPicks(ofTurn(2)).map(line => line.id)), []);
  });
});

describe('sourceHost', () => {
  it('prints the host, and a DOI with its number', () => {
    assert.equal(sourceHost('https://www.nasa.gov/humans-in-space/eclss/'), 'nasa.gov');
    assert.equal(sourceHost('https://doi.org/10.1126/science.1172339'), 'doi.org/10.1126/science.1172339');
    assert.equal(sourceHost('not an address'), 'not an address');
  });
});
