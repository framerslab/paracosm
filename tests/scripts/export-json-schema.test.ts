import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = resolve(import.meta.dirname, '..', '..');

interface JsonSchema { type?: string; required?: string[]; properties?: Record<string, JsonSchema>; items?: JsonSchema }

test('npm run export:json-schema writes a JSON Schema for the run artifact, the stream and the conversation twin', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-schema-'));
  try {
    execFileSync(process.execPath, ['--import', 'tsx', join(ROOT, 'scripts/export-json-schema.ts'), dir], { cwd: ROOT, stdio: 'pipe' });
    assert.deepEqual(readdirSync(dir).sort(), [
      'conversation-plan.schema.json', 'conversation-record.schema.json', 'conversation-twin.schema.json',
      'run-artifact.schema.json', 'stream-event.schema.json',
    ]);
    const read = (name: string) => JSON.parse(readFileSync(join(dir, `${name}.schema.json`), 'utf-8')) as JsonSchema;
    // A plan's limits have defaults, so the one field a caller must write is the sessions.
    assert.deepEqual(read('conversation-plan').required, ['sessions']);
    assert.equal(read('conversation-plan').properties?.maxSlots?.type, 'integer');
    const twin = read('conversation-twin');
    assert.ok(twin.required?.includes('traitScale'));
    assert.deepEqual(twin.properties?.subject?.required, ['id', 'name']);
    const record = read('conversation-record');
    assert.ok(record.required?.includes('sessions') && !record.required.includes('failure'));
    assert.ok(record.properties?.sessions?.items?.properties?.turns);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
