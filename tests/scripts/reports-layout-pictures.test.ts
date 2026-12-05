import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');
const workflowPath = '.github/workflows/reports-layout-pictures.yml';
const specPath = 'tests-e2e/specs/reports-layout.spec.ts';
const workflow = readFileSync(resolve(root, workflowPath), 'utf8');

test('only a Reports workflow or capture spec change triggers the pictures', () => {
  const paths = /^    paths:\n((?:      - [^\n]+\n)+)/m.exec(workflow)?.[1];
  assert.ok(paths, 'the pull request trigger lists paths');
  assert.deepEqual(
    paths.trimEnd().split('\n').map(line => line.trim().slice(2)).sort(),
    [workflowPath, specPath].sort(),
  );
});

test('the capture gate accepts the Reports spec and skips a base without it', () => {
  const step = workflow.split('      - name: Check for the Reports spec\n')[1]?.split('\n      - ')[0];
  const script = step?.split('        run: |\n')[1];
  assert.ok(script, 'the workflow checks for the spec before setting up Playwright');

  const emptyCheckout = mkdtempSync(join(tmpdir(), 'reports-capture-'));
  const output = join(emptyCheckout, 'output');
  const runGate = (cwd: string, phase: 'before' | 'after') => spawnSync('bash', ['-e', '-c', script], {
    cwd,
    env: { ...process.env, GITHUB_OUTPUT: output, REPORTS_CAPTURE: phase },
    encoding: 'utf8',
  });

  try {
    const missingBase = runGate(emptyCheckout, 'before');
    assert.equal(missingBase.status, 0, missingBase.stderr);
    assert.equal(readFileSync(output, 'utf8'), 'exists=false\n');
    const missingHead = runGate(emptyCheckout, 'after');
    assert.equal(missingHead.status, 1, missingHead.stderr);
    assert.equal(readFileSync(output, 'utf8'), 'exists=false\n');
    const existingSpec = runGate(root, 'after');
    assert.equal(existingSpec.status, 0, existingSpec.stderr);
    assert.equal(readFileSync(output, 'utf8'), 'exists=false\nexists=true\n');
  } finally {
    rmSync(emptyCheckout, { recursive: true, force: true });
  }
});
