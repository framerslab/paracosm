/**
 * The offline guard of tests/runtime/helpers/offline-guard.ts for a child
 * process, loaded with `--import`. The loopback ports the child may reach
 * are the comma-separated numbers in `PARACOSM_OFFLINE_ALLOW_PORTS`. Each
 * refused attempt is written to stderr as one line,
 * `[offline-guard] refused <host>:<port>`, which the parent test reads.
 */
import { installOfflineGuard, OfflineGuardError } from './offline-guard.js';

const ports = (process.env.PARACOSM_OFFLINE_ALLOW_PORTS ?? '')
  .split(',')
  .map(part => Number(part.trim()))
  .filter(port => Number.isInteger(port) && port > 0);

const guard = installOfflineGuard(ports);
const push = guard.blocked.push.bind(guard.blocked);
guard.blocked.push = (...targets: string[]) => {
  for (const target of targets) process.stderr.write(`[offline-guard] refused ${target}\n`);
  return push(...targets);
};

export { OfflineGuardError };
