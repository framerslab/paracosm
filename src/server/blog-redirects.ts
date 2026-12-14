/**
 * Where the blog's old addresses go. Paracosm's posts live on the AgentOS
 * blog, so every address under /blog answers a permanent redirect there: a
 * post that moved to its own page at the same slug, and the list, its pages,
 * the feed and any other slug to the blog itself. The Location is built from
 * this table alone, so nothing of the request goes into it.
 */
import { BLOG_HREF } from '../../assets/site-header.js';

/** The AgentOS blog, which the header's Blog key and the foot's Blog link open. */
export const AGENTOS_BLOG: string = BLOG_HREF;

/** The posts that moved to the AgentOS blog, each at the slug it had here. */
export const MOVED_POSTS: readonly string[] = Object.freeze([
  'digital-twin-playtesting',
  'llm-multi-agent-simulation-three-runs',
]);

/** The blog's old path; every address under it redirects. */
const BLOG_PATH = '/blog';

/**
 * The Location a path under /blog answers with a 301, or null for a path
 * that is not the blog's. `pathname` is the request's path without its query:
 * /blog?page=2 redirects as /blog does.
 */
export function blogRedirect(pathname: string): string | null {
  if (pathname !== BLOG_PATH && !pathname.startsWith(`${BLOG_PATH}/`)) return null;
  const rest = pathname.slice(BLOG_PATH.length + 1);
  const slug = rest.endsWith('/') ? rest.slice(0, -1) : rest;
  return MOVED_POSTS.includes(slug) ? `${AGENTOS_BLOG}${slug}/` : AGENTOS_BLOG;
}
