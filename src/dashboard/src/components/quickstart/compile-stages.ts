/**
 * The stages a brief's compile shows while it runs, worked out from the
 * steps the server has reported (`CompileStatus`).
 *
 * The middle stage names the web search a compile makes for the brief's
 * facts. A compile that makes none says so instead: on a model on this
 * computer the server skips it before the compile starts, and on a server
 * with no search key it skips it once it gets there.
 *
 * @module paracosm/dashboard/quickstart/compile-stages
 */
import type { CompileStatus } from './compile-poll';

/** One stage of the list: its words and the state of its latest step. */
export interface CompileStage {
  id: 'draft' | 'sources' | 'events';
  label: string;
  /** The latest status reported for it (`generating`, `done`, `skipped`, `failed`); absent until one is. */
  state?: string;
}

const STAGES: ReadonlyArray<{ id: CompileStage['id']; steps: readonly string[]; label: string }> = [
  { id: 'draft', steps: ['draft'], label: 'Draft the world' },
  { id: 'sources', steps: ['seed', 'grounding'], label: 'Ground it in sources' },
  { id: 'events', steps: ['milestones'], label: 'Write the departments and the events' },
];

/** The middle stage's words when the compile searches nothing. */
export const NO_WEB_SEARCH = 'No web search for this brief';

/** The stages with their words and states, and the index of the one last reported (-1 for none). */
export function compileStages(status: CompileStatus): { stages: CompileStage[]; current: number } {
  const steps = status.steps ?? [];
  // Grounding can be skipped after the seed's own search has run (the demo's
  // daily limit), and then the brief was searched for.
  const searched = (status.searches ?? []).some(search => search.query !== undefined);
  const stages = STAGES.map(({ id, steps: names, label }): CompileStage => {
    const state = steps.filter(step => names.includes(step.step)).at(-1)?.status;
    const unsearched = id === 'sources' && state === 'skipped' && !searched;
    return { id, label: unsearched ? NO_WEB_SEARCH : label, state };
  });
  const recent = steps.at(-1)?.step;
  return { stages, current: recent === undefined ? -1 : STAGES.findIndex(stage => stage.steps.includes(recent)) };
}
