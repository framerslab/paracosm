/**
 * Edit this scenario: the address that opens a scenario in Studio's
 * creator from wherever the product shows it (Watch's and Reports' run
 * menu, Run's reader of a scenario), and what the creator reads of it.
 *
 * The address names the scenario (`edit=`), where the press was made
 * (`from=`), and for a run the digest of the scenario's source the run
 * played (`played=`, or `none` for a run that records none), so the creator
 * can say whether the file it opens is the version the run played.
 *
 * @module paracosm/dashboard/studio/editScenario
 */

/** Where Edit this scenario was pressed. */
export type EditFrom = 'watch' | 'reports' | 'run';

/** What an Edit this scenario address asks of the creator. */
export interface EditRequest {
  id: string;
  from: EditFrom;
  /** The digest of the version the run played; null for a run that records none; undefined when no run is named (Run's reader). */
  played?: string | null;
}

/** The address of Edit this scenario. */
export function editScenarioHref(request: EditRequest): string {
  const params = new URLSearchParams({ tab: 'studio', edit: request.id, from: request.from });
  if (request.played !== undefined) params.set('played', request.played ?? 'none');
  return `/sim?${params.toString()}`;
}

/** The Edit this scenario request an address holds, or null. */
export function editRequestFrom(href: string): EditRequest | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const id = url.searchParams.get('edit');
  if (!id || !id.trim()) return null;
  const from = url.searchParams.get('from');
  const played = url.searchParams.get('played');
  return {
    id,
    from: from === 'reports' || from === 'run' ? from : 'watch',
    ...(played === null ? {} : { played: played === 'none' ? null : played }),
  };
}

/** The address with the Edit this scenario request taken out, once read. */
export function hrefWithoutEdit(href: string): string {
  const url = new URL(href);
  for (const key of ['edit', 'from', 'played']) url.searchParams.delete(key);
  return url.toString();
}

/**
 * True for an id the copies of one scenario take: the copy's own
 * (`mars-genesis-copy`), or the next free one (`mars-genesis-copy-2`) as
 * `freeId` writes it. A copy of the copy (`mars-genesis-copy-copy`) is
 * another scenario's.
 */
export function isCopyId(id: string, copyId: string): boolean {
  if (id === copyId) return true;
  const suffix = /-\d+$/.exec(id)?.[0];
  return suffix !== undefined && id === `${copyId.slice(0, 64 - suffix.length)}${suffix}`;
}

/**
 * The arrival line's sentences for a scenario opened by Edit this scenario:
 * whose it is and the id of the copy, then whether it is the version the
 * run played.
 */
export function arrivalWords(o: {
  name: string;
  /** Where the file came from, as GET /scenario/source names it. */
  kind: string;
  /** True for a built-in. */
  builtin: boolean;
  /** The id the copy opens under; null when the scenario opens as itself. */
  copyId: string | null;
  /** The digest of the file that opens; empty when it cannot be told, and then no sentence claims another version. */
  digest: string;
  /** Who holds the file that opens: this browser, when its copy is not the server's. */
  heldBy?: 'server' | 'browser';
  played?: string | null;
}): string {
  const whose = o.copyId === null
    ? ''
    : o.builtin
      ? `${o.name} is built in. This is your copy, under the id ${o.copyId}.`
      : o.kind === 'compiled'
        ? `${o.name} was written on Run. This is your copy, under the id ${o.copyId}.`
        : `This is your copy of ${o.name}, under the id ${o.copyId}.`;
  const here = o.heldBy === 'browser' ? 'This is the version this browser keeps.' : 'This is the version the server holds now.';
  const version = o.played === undefined
    ? ''
    : o.played === null
      ? `This run's file does not say which version of ${o.name} it played. ${here}`
      : o.digest && o.played !== o.digest
        // The browser's copy may be older than the run or newer: "another" holds for both.
        ? `This run played ${o.heldBy === 'browser' ? 'another' : 'an earlier'} version of ${o.name}. ${here}`
        : '';
  return [whose, version].filter(Boolean).join(' ');
}

/** The start view's sentence for a run whose scenario the server holds no more and this browser never kept. */
export function heldNowhere(id: string): string {
  return `This run played ${id}, which this server holds no more and this browser never kept. Drop its file, or start from a built-in.`;
}

/** The line for a scenario the server could not answer for now, beside a Try again key: it holds it, or may. */
export function notAnswered(id: string, status: number): string {
  return status === 503
    ? `The server is still loading ${id} after a restart. Try again in a few seconds.`
    : `${id} did not open. Try again in a few seconds.`;
}

/** The start view's sentence for a scenario its maker keeps to themselves. */
export const KEPT_BY_MAKER = 'This run played a scenario its maker keeps to themselves. Ask them for its file, or start from a built-in.';
