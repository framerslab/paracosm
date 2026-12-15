import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..', '..');

/** Runs Node with tsx from the repository root, the way the script is run by hand. */
function runNode(args: string[], env: NodeJS.ProcessEnv) {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env };
  delete childEnv.STORAGE_ADAPTER;
  return spawnSync(process.execPath, ['--import', 'tsx', ...args], { cwd: root, env: childEnv, encoding: 'utf8' });
}

/** Runs Node with tsx without blocking this process, so a stub server here can answer the child. */
function runNodeAsync(
  args: string[],
  env: NodeJS.ProcessEnv,
  stdin = '',
  cwd = root,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env };
  delete childEnv.STORAGE_ADAPTER;
  // An absolute loader URL, so the child can run from a folder with no node_modules.
  const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), ...args], { cwd, env: childEnv });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
  child.stdin.end(stdin);
  return new Promise((done) => child.on('close', (status) => done({ status, stdout, stderr })));
}

/**
 * Seeds signups in a child process that exits, so this process holds no open handle.
 * Each address in `confirmed` (by default every address) then confirms with the
 * token its signup returned, as its owner would from a confirmation email.
 */
function seedSignups(appDir: string, emails: string[], confirmed: string[] = emails): void {
  const seed = runNode(
    [
      '--input-type=module',
      '-e',
      `const { createWaitlistStore } = await import(${JSON.stringify(pathToFileURL(resolve(root, 'src/server/stores/waitlist.ts')).href)});
       const store = createWaitlistStore({ dbPath: process.env.SEED_DB });
       const confirmed = JSON.parse(process.env.SEED_CONFIRMED);
       for (const email of JSON.parse(process.env.SEED_EMAILS)) {
         const signup = await store.insertOrGetExisting({ email, name: 'Reader' });
         if (confirmed.includes(email) && !(await store.confirmByToken(signup.confirmToken))) {
           throw new Error('the confirmation token did not confirm ' + email);
         }
       }
       process.exit(0);`,
    ],
    {
      SEED_DB: join(appDir, 'data', 'waitlist.db'),
      SEED_EMAILS: JSON.stringify(emails),
      SEED_CONFIRMED: JSON.stringify(confirmed),
    },
  );
  assert.equal(seed.status, 0, seed.stderr);
}

/** Adds addresses to the suppression list the way an operator does, through scripts/mail-suppress.ts. */
async function suppressAddresses(appDir: string, addresses: string[]): Promise<void> {
  const suppress = await runNodeAsync(['scripts/mail-suppress.ts'], { APP_DIR: appDir }, `${addresses.join('\n')}\n`);
  assert.equal(suppress.status, 0, suppress.stderr);
}

/** A local stand-in for the Resend API that records every email it is asked to send. */
async function resendStub() {
  const sent: Array<{ to: string; text: string; html: string; headers?: Record<string, string> }> = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => (raw += chunk));
    req.on('end', () => {
      sent.push(JSON.parse(raw));
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' });
      res.end(JSON.stringify({ id: `msg_${sent.length}` }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    sent,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}

test('a dry run prints counts only: confirmed, suppressed and to be sent, and no address', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-'));
  try {
    seedSignups(
      appDir,
      ['reader@example.com', 'second.reader@example.com', 'never.confirmed@example.com', 'kept.out@example.com'],
      ['reader@example.com', 'second.reader@example.com', 'kept.out@example.com'],
    );
    await suppressAddresses(appDir, ['kept.out@example.com']);

    const result = runNode(['scripts/send-waitlist-broadcast.ts', '--dry-run'], { APP_DIR: appDir, RESEND_API_KEY: '' });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\[broadcast\] 3 of 4 signups confirmed, 3 selected/);
    assert.match(result.stdout, /\[dry-run\] would send 2, suppressed 1; nothing sent/);
    assert.equal(/@example\.com/.test(result.stdout + result.stderr), false, `a dry run must print no address, got ${result.stdout}`);
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('the broadcast refuses to run when no signup is confirmed, and sends nothing', async () => {
  for (const args of [[], ['--dry-run']]) {
    const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-unconfirmed-'));
    const stub = await resendStub();
    try {
      // Signups from a form that never asked their owners to confirm.
      seedSignups(appDir, ['typed.by.anyone@example.com', 'reader@example.com'], []);

      const result = await runNodeAsync(['scripts/send-waitlist-broadcast.ts', ...args], {
        APP_DIR: appDir,
        RESEND_API_KEY: 're_broadcast_test',
        RESEND_BASE_URL: stub.url,
        MAIL_POSTAL_ADDRESS: 'Example Sender LLC, 100 Test Street, Testville, NV 89000',
      });

      assert.notEqual(result.status, 0, `${args.join(' ') || 'send'}: ${result.stdout}`);
      assert.match(result.stderr, /none of the 2 signups .* is confirmed/);
      assert.equal(stub.sent.length, 0, 'an unconfirmed list must get no email');
      assert.equal(/@example\.com/.test(result.stdout + result.stderr), false, 'the refusal must print no address');
    } finally {
      await stub.close();
      rmSync(appDir, { recursive: true, force: true });
    }
  }
});

test('the broadcast mails confirmed addresses only, and skips an unconfirmed one', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-confirmed-'));
  const stub = await resendStub();
  try {
    seedSignups(appDir, ['reader@example.com', 'typed.by.anyone@example.com'], ['reader@example.com']);

    const result = await runNodeAsync(['scripts/send-waitlist-broadcast.ts'], {
      APP_DIR: appDir,
      RESEND_API_KEY: 're_broadcast_test',
      RESEND_BASE_URL: stub.url,
      MAIL_POSTAL_ADDRESS: 'Example Sender LLC, 100 Test Street, Testville, NV 89000',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(stub.sent.map((mail) => mail.to), ['reader@example.com']);
    assert.match(result.stdout, /done: sent=1 failed=0 suppressed=0/);
    assert.equal(result.stdout.includes('typed.by.anyone'), false, 'an unconfirmed address must not be printed');
  } finally {
    await stub.close();
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('a real broadcast refuses to start without the postal address and sends nothing', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-postal-'));
  // Run from an empty folder, so no .env can supply the address.
  const workDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-postal-cwd-'));
  const stub = await resendStub();
  try {
    seedSignups(appDir, ['reader@example.com']);

    const result = await runNodeAsync(
      [resolve(root, 'scripts/send-waitlist-broadcast.ts')],
      {
        APP_DIR: appDir,
        RESEND_API_KEY: 're_broadcast_test',
        RESEND_BASE_URL: stub.url,
        MAIL_POSTAL_ADDRESS: '',
      },
      '',
      workDir,
    );

    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /MAIL_POSTAL_ADDRESS/);
    assert.equal(stub.sent.length, 0);
  } finally {
    await stub.close();
    rmSync(appDir, { recursive: true, force: true });
    rmSync(workDir, { recursive: true, force: true });
  }
});

test('the broadcast skips a suppressed address and every email it sends carries the unsubscribe link and headers', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-send-'));
  const stub = await resendStub();
  try {
    seedSignups(appDir, ['reader@example.com', 'kept.out@example.com']);

    // The operator's list arrives on standard input, one address a line.
    const suppress = await runNodeAsync(['scripts/mail-suppress.ts'], { APP_DIR: appDir }, 'Kept.Out@Example.com\nnot an address\n');
    assert.equal(suppress.status, 0, suppress.stderr);
    assert.match(suppress.stdout, /1 address suppressed/);
    assert.equal(suppress.stdout.includes('kept.out'), false, 'the suppression script must not print the addresses');

    const result = await runNodeAsync(['scripts/send-waitlist-broadcast.ts'], {
      APP_DIR: appDir,
      RESEND_API_KEY: 're_broadcast_test',
      RESEND_BASE_URL: stub.url,
      MAIL_POSTAL_ADDRESS: 'Example Sender LLC, 100 Test Street, Testville, NV 89000',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /done: sent=1 failed=0 suppressed=1/);
    assert.equal(result.stdout.includes('kept.out'), false, 'the broadcast must not print a suppressed address');
    assert.deepEqual(stub.sent.map((mail) => mail.to), ['reader@example.com']);
    const [mail] = stub.sent;
    const link = /^<(https:\/\/paracosm\.agentos\.sh\/unsubscribe\?t=[A-Za-z0-9_-]{43})>$/.exec(mail.headers?.['List-Unsubscribe'] ?? '');
    assert.ok(link, `List-Unsubscribe must hold the one-click link, got ${JSON.stringify(mail.headers)}`);
    assert.equal(mail.headers?.['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.ok(mail.text.includes(`Unsubscribe: ${link[1]}`));
    assert.ok(mail.html.includes(`href="${link[1]}"`));
    assert.ok(mail.text.includes('Example Sender LLC, 100 Test Street, Testville, NV 89000'));
  } finally {
    await stub.close();
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('a dry run leaves an existing mail store untouched', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-dry-store-'));
  try {
    seedSignups(appDir, ['reader@example.com']);
    // An empty file is a valid, empty SQLite database with no tables.
    mkdirSync(join(appDir, 'data'), { recursive: true });
    const mailDb = join(appDir, 'data', 'mail.db');
    writeFileSync(mailDb, '');

    const result = await runNodeAsync(['scripts/send-waitlist-broadcast.ts', '--dry-run'], { APP_DIR: appDir, RESEND_API_KEY: '' });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\[dry-run\] would send 1, suppressed 0; nothing sent/);
    assert.equal(statSync(mailDb).size, 0, 'a dry run must write nothing to the mail store');
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('a real broadcast refuses a MAIL_LINK_BASE that is not an https origin and sends nothing', async () => {
  for (const linkBase of ['https://paracosm.agentos.sh/mail', 'http://paracosm.agentos.sh', 'paracosm.agentos.sh']) {
    const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-base-'));
    const stub = await resendStub();
    try {
      seedSignups(appDir, ['reader@example.com']);
      const result = await runNodeAsync(['scripts/send-waitlist-broadcast.ts'], {
        APP_DIR: appDir,
        RESEND_API_KEY: 're_broadcast_test',
        RESEND_BASE_URL: stub.url,
        MAIL_POSTAL_ADDRESS: 'Example Sender LLC, 100 Test Street, Testville, NV 89000',
        MAIL_LINK_BASE: linkBase,
      });
      assert.equal(result.status, 1, `${linkBase}: ${result.stdout}`);
      assert.match(result.stderr, /MAIL_LINK_BASE/);
      assert.equal(stub.sent.length, 0, `${linkBase} must not send`);
    } finally {
      await stub.close();
      rmSync(appDir, { recursive: true, force: true });
    }
  }
});

test('quoted values in .env reach the email without their quotes', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-env-'));
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-broadcast-env-app-'));
  const stub = await resendStub();
  try {
    seedSignups(appDir, ['reader@example.com']);
    writeFileSync(
      join(workDir, '.env'),
      [
        `APP_DIR=${appDir}`,
        'MAIL_POSTAL_ADDRESS="Example Sender LLC, 100 Test Street, Testville, NV 89000"',
        "MAIL_LINK_BASE='https://paracosm.agentos.sh'",
        '',
      ].join('\n'),
    );
    // Empty values, so whatever this process has set leaves the child to read them from .env.
    const env: NodeJS.ProcessEnv = {
      APP_DIR: '',
      MAIL_POSTAL_ADDRESS: '',
      MAIL_LINK_BASE: '',
      RESEND_API_KEY: 're_broadcast_test',
      RESEND_BASE_URL: stub.url,
    };
    const result = await runNodeAsync([resolve(root, 'scripts/send-waitlist-broadcast.ts')], env, '', workDir);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(stub.sent.length, 1);
    const [mail] = stub.sent;
    assert.ok(mail.text.includes('\nExample Sender LLC, 100 Test Street, Testville, NV 89000\n'), mail.text);
    assert.equal(mail.text.includes('"Example'), false, 'the quotes must not reach the email');
    assert.match(mail.headers?.['List-Unsubscribe'] ?? '', /^<https:\/\/paracosm\.agentos\.sh\/unsubscribe\?t=[A-Za-z0-9_-]{43}>$/);
  } finally {
    await stub.close();
    rmSync(workDir, { recursive: true, force: true });
    rmSync(appDir, { recursive: true, force: true });
  }
});
