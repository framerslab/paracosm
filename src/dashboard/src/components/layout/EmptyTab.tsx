import type { MouseEvent } from 'react';
import { useDashboardNavigation } from '../../App';
import { createDashboardTabHref } from '../../tab-routing';
import { forgetInstead } from '../quickstart/first-screen/insteadAddress';
import { atLimitChoice } from '../quickstart/first-screen/launchFailure';
import { useServerFacts } from '../quickstart/first-screen/useServerFacts';
import { EmptyTabPage, type EmptyTabKind } from './EmptyTabPage';
import { buildReplayHref } from './LoadMenu.helpers';

/**
 * What Watch (`kind` "watch") or Reports ("reports") shows with no run: its
 * title, a line on how a run gets there, Go to Run, and Watch your last run
 * again when the server still holds this visitor's last run. Over a digital
 * twin's run ("twin") Reports says where to read it, with the way there.
 */
export function EmptyTab({ kind, missingReplay = false }: { kind: EmptyTabKind; missingReplay?: boolean }) {
  const navigate = useDashboardNavigation();
  const { sessions } = useServerFacts();
  const choice = atLimitChoice(sessions.rows);
  const base = typeof window === 'undefined' ? '' : window.location.href;
  const replay = choice.kind === 'own' && base ? buildReplayHref(base, choice.row.id) : undefined;
  const twin = kind === 'twin';
  // Leaving a replay that is not there leaves its saved-run marks with it.
  const clean = base && missingReplay ? forgetInstead(new URL(base)) : null;
  clean?.searchParams.delete('replay');
  const href = !base ? undefined
    : twin ? createDashboardTabHref(base, 'sim') : createDashboardTabHref(clean?.href ?? base, 'quickstart');
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    if (missingReplay || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(twin ? 'sim' : 'quickstart');
  };

  return <EmptyTabPage kind={kind} missingReplay={missingReplay} href={href} lastRunHref={replay} onGo={go} />;
}
