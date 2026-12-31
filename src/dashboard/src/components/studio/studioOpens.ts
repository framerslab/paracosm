import { scenarioFromHref } from './creator/creatorView';
import { editRequestFrom } from './editScenario';
import { getDashboardTabAndSubFromHref } from '../../tab-routing';

/**
 * The screen Studio opens on by an address: its start, the creator with the
 * scenario the address names, or Branches.
 */
export function studioOpens(href: string): 'start' | 'scenario' | 'branches' {
  if (editRequestFrom(href) !== null) return 'scenario';
  if (getDashboardTabAndSubFromHref(href).sub === 'branches') return 'branches';
  return scenarioFromHref(href) !== null ? 'scenario' : 'start';
}
