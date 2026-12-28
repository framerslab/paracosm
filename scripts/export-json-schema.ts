/**
 * Emits JSON Schema artifacts for non-TS consumers.
 *
 * Output:
 *   - schema/run-artifact.schema.json
 *   - schema/stream-event.schema.json
 *   - schema/conversation-twin.schema.json
 *   - schema/conversation-plan.schema.json
 *   - schema/conversation-record.schema.json
 *
 * The twin and the plan are described as a caller writes them, so a limit
 * that has a default is optional. What JSON Schema cannot say, such as the
 * strike count that must follow from the patience percentile, only the Zod
 * schemas and `paracosm twin check` hold.
 *
 * Consumed by any language ecosystem that generates types from JSON
 * Schema (Python via `datamodel-codegen`, Go via `quicktype`, etc.).
 *
 * Uses Zod v4's native `z.toJSONSchema()` — no third-party converter dep.
 *
 * Run: `npm run export:json-schema`, or with `-- <dir>` to write elsewhere.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { RunArtifactSchema, StreamEventSchema } from '../src/engine/schema/index.js';
import {
  ConversationPlanSchema, ConversationRecordSchema, ConversationTwinSchema,
} from '../src/runtime/conversation-twin/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2] ? resolve(process.argv[2]) : join(__dirname, '..', 'schema');

/** Each file's JSON Schema. */
const SCHEMAS = {
  'run-artifact.schema.json': z.toJSONSchema(RunArtifactSchema),
  'stream-event.schema.json': z.toJSONSchema(StreamEventSchema),
  'conversation-twin.schema.json': z.toJSONSchema(ConversationTwinSchema, { io: 'input' }),
  'conversation-plan.schema.json': z.toJSONSchema(ConversationPlanSchema, { io: 'input' }),
  'conversation-record.schema.json': z.toJSONSchema(ConversationRecordSchema),
};

mkdirSync(outDir, { recursive: true });

console.log('Exported:');
for (const [file, schema] of Object.entries(SCHEMAS)) {
  writeFileSync(join(outDir, file), JSON.stringify(schema, null, 2) + '\n');
  console.log(`  ${file}`);
}
