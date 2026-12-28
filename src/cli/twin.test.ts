import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  IPIP_HEXACO_NORM_2007, conversationTwinFromSubject, instruments, sampleTwinProfiles, scoreInventory, scoreQuestionnaire,
  DEFAULT_GRID_24, MINI_IPIP_NORM_2011,
} from '../engine/conversation-twin/index.js';
import { dispatch } from '../server/router.js';
import { runTwin } from './twin.js';

let dir = '';
before(() => { dir = mkdtempSync(join(tmpdir(), 'paracosm-twin-')); });
after(() => rmSync(dir, { recursive: true, force: true }));

/** Writes a file of JSON and returns its path. */
function file(name: string, value: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

/**
 * Runs the command and keeps what it writes. It runs in one go, so nothing of
 * the test runner's own output can land in between.
 */
function twin(...argv: string[]): { exitCode: number; stdout: string; stderr: string } {
  const written = { stdout: '', stderr: '' };
  const kept = { stdout: process.stdout.write, stderr: process.stderr.write };
  for (const stream of ['stdout', 'stderr'] as const) {
    process[stream].write = ((chunk: string) => {
      written[stream] += chunk;
      return true;
    }) as typeof process.stdout.write;
  }
  try {
    const exitCode = runTwin(argv);
    return { exitCode, ...written };
  } finally {
    process.stdout.write = kept.stdout;
    process.stderr.write = kept.stderr;
  }
}

const VALID = conversationTwinFromSubject(
  { id: 'u-07', name: 'Dalia', personality: { agreeableness: 0.28 } },
  {
    traitScale: { kind: 'percentile', instrument: 'ipip-hexaco-240', norm: IPIP_HEXACO_NORM_2007.id },
    facets: { patience: 0.22 },
    style: { length: 'terse', register: 'casual', directness: 'blunt', emoji: false, typos: 'none', words: [6, 30] },
    goals: { longTerm: 'run a 10k', bySession: [] },
    values: ['being remembered', 'plain answers'],
  },
);
const INVALID = { ...VALID, id: 'u-08', patience: { strikes: 5, from: 'facets.patience' } };

describe('paracosm twin check', () => {
  it('exits 0 on a valid record and on a list of them', () => {
    const one = twin('check', file('one.json', VALID));
    assert.deepEqual([one.exitCode, one.stderr], [0, '']);
    assert.match(one.stdout, /one\.json: 1 twin, valid\n$/);
    assert.match(twin('check', file('two.json', [VALID, { ...VALID, id: 'u-09' }])).stdout, /2 twins, all valid\n$/);
  });

  it("exits 1 and names the record and the field's path", () => {
    const one = twin('check', file('bad.json', INVALID));
    assert.equal(one.exitCode, 1);
    assert.match(one.stderr, /^ {2}patience\.strikes: must equal 3 for facets\.patience 0\.22$/m);
    const { traitScale: _traitScale, ...unscaled } = VALID;
    const list = twin('check', file('list.json', [VALID, INVALID, unscaled]));
    assert.equal(list.exitCode, 1);
    assert.match(list.stderr, /^ {2}\[1\] patience\.strikes: must equal 3 for facets\.patience 0\.22$/m);
    assert.match(list.stderr, /^ {2}\[2\] traitScale: /m);
    assert.doesNotMatch(list.stderr, /\[0\]/);
  });

  it('exits 1 on a file it cannot read, an empty list and no file at all', () => {
    for (const argv of [['check', join(dir, 'none.json')], ['check', file('empty.json', [])], ['check'], ['chekc'], []]) {
      const { exitCode, stderr } = twin(...argv);
      assert.equal(exitCode, 1, argv.join(' '));
      assert.match(stderr, /^paracosm twin: .+\nRun `paracosm help twin` for usage\.\n$/);
    }
  });
});

describe('the paracosm command', () => {
  it('hands `twin` its arguments and passes its exit code on', async () => {
    const out = join(dir, 'routed.json');
    assert.deepEqual(await dispatch(['twin', 'sample', '--n', '1', '--seed', 's', '--out', out]), { exitCode: 0 });
    assert.equal((JSON.parse(readFileSync(out, 'utf-8')) as unknown[]).length, 1);
    assert.deepEqual(await dispatch(['twin', 'check', file('routed-bad.json', INVALID)]), { exitCode: 1 });
  });
});

describe('paracosm twin sample', () => {
  it('writes the same bytes twice for a seed, and what sampleTwinProfiles draws', () => {
    const paths = ['a.json', 'b.json'].map((name) => join(dir, name));
    for (const path of paths) assert.equal(twin('sample', '--n', '24', '--seed', 's', '--out', path).exitCode, 0);
    const [a, b] = paths.map((path) => readFileSync(path, 'utf-8'));
    assert.equal(a, b);
    assert.deepEqual(JSON.parse(a), sampleTwinProfiles({ n: 24, grid: DEFAULT_GRID_24, norm: IPIP_HEXACO_NORM_2007, seed: 's' }));
    // Without --out the same text goes to standard output, and another seed gives another.
    assert.equal(twin('sample', '--n', '24', '--seed', 's', '--grid', 'default-24').stdout, a);
    assert.notEqual(twin('sample', '--n', '24', '--seed', 't').stdout, a);
  });

  it('refuses a missing seed, a count that is none and a grid it does not have', () => {
    const refused = (...argv: string[]) => {
      const { exitCode, stderr } = twin('sample', ...argv);
      assert.equal(exitCode, 1);
      return stderr;
    };
    assert.match(refused('--n', '24'), /--seed is required/);
    assert.match(refused('--n', 'many', '--seed', 's'), /--n must be a whole number above 0, not many/);
    assert.match(refused('--n', '1', '--seed', 's', '--grid', 'other'), /--grid must be one of default-24, not other/);
    assert.match(refused('--n', '1', '--sed', 's'), /unknown option --sed/);
  });
});

describe('paracosm twin score', () => {
  it('prints the scores the library gives', () => {
    const { ipipHexaco240, miniIpip20, sessionQuestionnaireV1 } = instruments;
    const long = ipipHexaco240.items.map(({ id }, i) => ({ id, value: 1 + (i % 5) }));
    const short = miniIpip20.items.map(({ id }, i) => ({ id, value: 1 + (i % 7) }));
    const session = sessionQuestionnaireV1.items.map(({ id, scale }) => ({ id, value: scale.kind === 'text' ? 'It listened.' : 4 }));
    const cases = [
      ['ipip-hexaco-240', long, scoreInventory(long, ipipHexaco240, IPIP_HEXACO_NORM_2007)],
      ['mini-ipip-20', short, scoreInventory(short, miniIpip20, MINI_IPIP_NORM_2011)],
      ['session-v1', session, scoreQuestionnaire(session, sessionQuestionnaireV1)],
    ] as const;
    for (const [instrument, answers, scores] of cases) {
      const { exitCode, stdout } = twin('score', '--instrument', instrument, '--answers', file(`${instrument}.json`, answers));
      assert.equal(exitCode, 0);
      assert.deepEqual(JSON.parse(stdout), scores);
    }
  });

  it('says in one line which answer is missing', () => {
    const [, ...rest] = instruments.miniIpip20.items.map(({ id }) => ({ id, value: 4 }));
    const { exitCode, stderr } = twin('score', '--instrument', 'mini-ipip-20', '--answers', file('short.json', rest));
    assert.equal(exitCode, 1);
    assert.match(stderr, /^paracosm twin: answers to mini-ipip-20 cannot be scored: mini-01 has no answer\n/);
  });
});
