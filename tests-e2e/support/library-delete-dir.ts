/** The folder the Library delete fixture on `port` keeps its runs and replays in, which its spec reads. */
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function libraryDeleteDir(port: number): string {
  return join(tmpdir(), `paracosm-e2e-library-delete-${port}`);
}
