/**
 * The `paracosm` command on a model on this machine, with no network.
 *
 * Each test runs the real command (src/cli/run.ts) in a child process with
 * the offline guard loaded first (tests/runtime/helpers/
 * offline-guard-preload.ts): the child may reach the stub Ollama's loopback
 * port and nothing else, and every refused attempt is a line on its stderr.
 * Fake OpenAI and Anthropic keys sit in the child's environment, so a call
 * that fell back to a hosted provider would try to leave.
 *
 * - `paracosm run 2 --provider ollama --model <name> --base-url <url>` runs
 *   Mars Genesis for two turns on the stub, prints each turn and saves the
 *   run.
 * - `paracosm compile <scenario> --provider ollama --model <name>` compiles
 *   on the stub found through `OLLAMA_BASE_URL`.
 * - With Ollama stopped, `paracosm run --provider ollama` exits 1 with the
 *   message that says how to start it, and saves nothing.
 *
 * The child runs asynchronously, so the stub in this process answers it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeOllamaExchanges, startStubOllama } from '../runtime/helpers/stub-ollama-server.js';
import { newStepLog, stepReply } from '../runtime/helpers/stub-ollama-steps.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MODEL = 'qwen2.5:7b';

interface Outcome { code: number | null; stdout: string; stderr: string }

/** Run `paracosm <args>` with the offline guard, reaching only `port`. */
function paracosm(args: readonly string[], env: Record<string, string>, port: number): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      '--import', 'tsx',
      '--import', './scripts/test-css-stub.mjs',
      '--import', './tests/runtime/helpers/offline-guard-preload.ts',
      'src/cli/run.ts', ...args,
    ], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH ?? '',
        HOME: process.env.HOME ?? '',
        OPENAI_API_KEY: 'sk-not-a-real-key-for-a-test',
        ANTHROPIC_API_KEY: 'sk-ant-not-a-real-key-for-a-test',
        PARACOSM_OFFLINE_ALLOW_PORTS: String(port),
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 240_000);
    child.on('error', reject);
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

const refusals = (stderr: string) => stderr.split('\n').filter(line => line.startsWith('[offline-guard] refused'));

test('paracosm run --provider ollama --model <name> --base-url <url> runs two turns on the local model, prints them and saves the run', async () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'paracosm-cli-ollama-'));
  const log = newStepLog();
  const stub = await startStubOllama({ models: [MODEL], reply: request => stepReply(request, log) });
  try {
    const out = await paracosm(
      ['run', '2', '--provider', 'ollama', '--model', MODEL, '--base-url', stub.url],
      { PARACOSM_OUTPUT_DIR: outputDir },
      stub.port,
    );
    const context = `exit ${out.code}\nstdout tail:\n${out.stdout.slice(-3000)}\nstderr tail:\n${out.stderr.slice(-3000)}\n${describeOllamaExchanges(stub.seen).slice(-4000)}`;
    assert.equal(out.code, 0, context);
    assert.deepEqual(refusals(out.stderr), [], 'no request tried to leave the machine');
    assert.match(out.stdout, /Turn 1\/2\./, 'the run prints turn 1');
    assert.match(out.stdout, /Turn 2\/2\./, 'the run prints turn 2');
    assert.match(out.stdout, /COMPLETE/, 'the run prints its summary');
    const chats = stub.seen.filter(e => e.path === '/api/chat');
    assert.ok(chats.length > 0, 'the run sent its model calls to the stub Ollama');
    assert.deepEqual([...new Set(chats.map(e => e.model))], [MODEL], 'every model call named the model given with --model');
    // Each call was a turn step the stub answers with what its schema takes, so no turn ran on a fallback.
    assert.deepEqual(log.unrecognized, [], `every model call was a step the stub answers (answered: ${[...new Set(log.kinds)].join(', ')})`);
    assert.ok(log.kinds.includes('department'), 'the departments reported on the stub');
    assert.ok(log.kinds.filter(k => k.startsWith('decision:')).length >= 2, `the commander decided on the stub, a turn each (answered: ${log.kinds.join(', ')})`);
    const saved = readdirSync(outputDir).filter(name => name.endsWith('.json'));
    assert.equal(saved.length, 1, `the run saved its file (${readdirSync(outputDir).join(', ')})`);
    const artifact = JSON.parse(readFileSync(join(outputDir, saved[0]), 'utf-8')) as { cost?: { totalUSD?: number } };
    assert.equal(artifact.cost?.totalUSD, 0, 'the saved run costs nothing');
  } finally {
    await stub.close();
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test('paracosm compile --provider ollama finds Ollama through OLLAMA_BASE_URL and compiles on it', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'paracosm-cli-ollama-cache-'));
  const log = newStepLog();
  const stub = await startStubOllama({ models: [MODEL], reply: request => stepReply(request, log) });
  try {
    const out = await paracosm(
      ['compile', 'scenarios/submarine.json', '--provider', 'ollama', '--model', MODEL, '--no-web-search', '--cache-dir', cacheDir],
      { OLLAMA_BASE_URL: stub.url },
      stub.port,
    );
    const context = `exit ${out.code}\nstdout:\n${out.stdout.slice(-3000)}\nstderr:\n${out.stderr.slice(-3000)}`;
    assert.equal(out.code, 0, context);
    assert.match(out.stdout, new RegExp(`Provider: ollama \\| Model: ${MODEL.replace('.', '\\.')}`), 'the compile prints the provider and model it runs on');
    assert.match(out.stdout, /Scenario compiled:/, context);
    assert.deepEqual(refusals(out.stderr), [], 'no request tried to leave the machine');
    assert.ok(stub.seen.some(e => e.path === '/api/chat'), 'the compile called the stub Ollama');
    // Each part was written from the stub's answer: none fell back.
    assert.doesNotMatch(out.stdout, /FALLBACK/, context);
    assert.deepEqual(log.unrecognized, [], 'every compile call was a step the stub answers');
    for (const kind of ['compile:milestones', 'compile:director']) {
      assert.ok(log.kinds.includes(kind), `the stub answered the ${kind} step (answered: ${[...new Set(log.kinds)].join(', ')})`);
    }
  } finally {
    await stub.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test('paracosm run --provider ollama with Ollama stopped exits 1 with the message that says how to start it, and saves nothing', async () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'paracosm-cli-ollama-down-'));
  const stopped = await startStubOllama({ models: [MODEL], reply: () => '{}' });
  await stopped.close();
  try {
    const out = await paracosm(
      ['run', '2', '--provider', 'ollama', '--model', MODEL],
      { PARACOSM_OUTPUT_DIR: outputDir, OLLAMA_BASE_URL: stopped.url },
      stopped.port,
    );
    assert.equal(out.code, 1, `exit ${out.code}\n${out.stdout.slice(-2000)}\n${out.stderr.slice(-2000)}`);
    assert.ok(
      out.stderr.includes(`Can't reach Ollama at ${stopped.url}. Start it with \`ollama serve\`.`),
      `stderr names the address and the command (read ${out.stderr.slice(-1500)})`,
    );
    assert.deepEqual(refusals(out.stderr), [], 'no request went to OpenAI, Anthropic or any other host');
    assert.deepEqual(readdirSync(outputDir), [], 'no partial run is saved');
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});
