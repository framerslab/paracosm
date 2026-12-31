/** Types of assets/site-header.js, the one header of every page Paracosm serves. */

/** A page the header stands over: the landing page, the About, FAQ, Contact, Privacy, Terms and digital twin API pages, the dashboard, the API docs, a missing page or an email link. */
export type SiteHeaderPage = 'landing' | 'about' | 'faq' | 'contact' | 'privacy' | 'terms' | 'digital-twin' | 'sim' | 'docs' | 'not-found' | 'unsubscribe';

/** A dashboard tab. */
export type SiteHeaderTab = 'quickstart' | 'sim' | 'reports' | 'studio' | 'viz' | 'chat' | 'library' | 'settings' | 'about';

/** A link of More's menu. */
export interface SiteHeaderLink {
  /** The link's name. */
  readonly label: string;
  /** Its address. */
  readonly href: string;
  /** Whether it opens another site in a new tab. */
  readonly external: boolean;
  /** The line under its name. */
  readonly description: string;
}

/** A key of the row after the dashboard's tabs, Docs, About or Blog, or the FAQ or digital twin API link More's menu holds. */
export interface SiteHeaderRowLink {
  /** The key's name in the markup (`data-fold-key`), and the page it marks as open. */
  readonly id: 'docs' | 'faq' | 'about' | 'blog' | 'digital-twin';
  /** The key's word. */
  readonly label: string;
  /** The page it opens. */
  readonly href: string;
  /** The line under its name where More's menu holds it. */
  readonly description: string;
}

/** A row of one of More's groups. */
export type SiteHeaderMenuItem =
  /** A dashboard tab. */
  | { readonly kind: 'tab'; readonly tab: SiteHeaderTab; readonly label: string; readonly description: string }
  /** How it works: a card on the dashboard, the landing page's section elsewhere. */
  | { readonly kind: 'how'; readonly label: string; readonly description: string }
  /** A section of the landing page, by its hash. */
  | { readonly kind: 'section'; readonly id: 'features'; readonly label: string; readonly hash: string; readonly description: string }
  /** A link; `page` names the page it marks as open, and `section` the id its press sends with SECTION_EVENT. */
  | ({ readonly kind: 'link'; readonly page?: SiteHeaderPage; readonly section?: 'faq' } & SiteHeaderLink);

/** A group of More's menu: its name, shown over its rows. */
export interface SiteHeaderMenuGroup {
  readonly name: string;
  readonly items: readonly SiteHeaderMenuItem[];
}

/** The header's words. */
export declare const HEADER_WORDS: Readonly<{
  skip: string;
  home: string;
  sections: string;
  more: string;
  menu: string;
  howItWorks: string;
  switchToLight: string;
  switchToDark: string;
  lookNotKept: string;
  previous: string;
  next: string;
  githubName: string;
}>;
/** The foot's words: its fold key, open and folded, and the arrow keys of its row of links. */
export declare const FOOT_WORDS: Readonly<{
  hide: string;
  show: string;
  earlier: string;
  later: string;
}>;
/** Where this browser keeps the foot's fold for every page: `folded` or `open`. */
export declare const FOOT_KEY: string;
/** The repository, which the GitHub key opens. */
export declare const GITHUB_HREF: string;
/** The AgentOS website, which the header and footer link. */
export declare const AGENTOS_HREF: string;
/** The AgentOS documentation home (`https://docs.agentos.sh/`). */
export declare const AGENTOS_DOCS_HREF: string;
/** The Paracosm overview guide on AgentOS Docs (`/features/paracosm`). */
export declare const AGENTOS_PARACOSM_GUIDE_HREF: string;
/** The Paracosm Digital Twin API guide on AgentOS Docs (`/features/paracosm-digital-twin`). */
export declare const AGENTOS_DIGITAL_TWIN_GUIDE_HREF: string;
/** The generated Paracosm TypeScript SDK reference on AgentOS Docs (`/paracosm/paracosm`). */
export declare const AGENTOS_PARACOSM_SDK_HREF: string;
/** The AgentOS blog, where Paracosm's posts are, which the row's Blog key and the foot open in this tab. */
export declare const BLOG_HREF: string;
/** The package on npm. */
export declare const NPM_HREF: string;
/**
 * The event a press of the GitHub key, or of GitHub in More's Code group,
 * sends on the document, with `detail.from` set to `header`. Each page counts it through its own
 * consent-aware analytics.
 */
export declare const GITHUB_EVENT: string;
/**
 * The event a press of FAQ, About or Features sends, in the row or in More's
 * menu, with `detail.id` the key's name: `faq`, `about` or `features`.
 */
export declare const SECTION_EVENT: string;
/** The GitHub mark, drawn in the page's own HTML and hidden from a screen reader. */
export declare function githubMarkSvg(): string;
/** Each dashboard tab's name, as the header and its MORE menu show it. */
export declare const TAB_NAMES: Readonly<Record<SiteHeaderTab, string>>;
/** The line under each dashboard tab's name in More's menu. */
export declare const MORE_TAB_LINES: Readonly<Record<'sim' | 'reports' | 'studio' | 'viz' | 'chat' | 'library' | 'settings', string>>;
/** The dashboard tabs the row shows as keys, in order. */
export declare const ROW_TABS: readonly ['quickstart', 'sim', 'studio', 'viz', 'library'];
/** The dashboard tabs More's menu always holds, in its Dashboard group, in order. */
export declare const MENU_TABS: readonly ['reports', 'chat', 'settings'];
/** The row's three keys after the dashboard's tabs, in order: Docs, About and Blog. */
export declare const ROW_LINKS: readonly SiteHeaderRowLink[];
/** The FAQ page, which More's Paracosm group always holds. */
export declare const FAQ_LINK: SiteHeaderRowLink;
/** The digital twin API page, which More's Paracosm group holds above the FAQ. */
export declare const TWIN_LINK: SiteHeaderRowLink;
/** Every key of the row before More, in order, by the name its `data-fold-key` carries. */
export declare const ROW_KEYS: readonly string[];
/** The code's two links in More's menu, GitHub and npm, each with its line. */
export declare const PACKAGE_LINKS: readonly SiteHeaderLink[];
/** More's menu, group by group: Dashboard (Reports, Chat and Settings), Paracosm, AgentOS and Code. */
export declare const MORE_GROUPS: readonly SiteHeaderMenuGroup[];
/**
 * The fold steps, from wide to narrow, for a row that does not fit.
 * Step n hides what steps 1 to n name.
 */
export declare const FOLD_STEPS: readonly string[];
/** The default address of a dashboard tab. About is the site's About page. */
export declare function tabHref(tab: SiteHeaderTab): string;
/** The orbit mark, drawn in the page's own HTML and hidden from a screen reader. */
export declare function markSvg(): string;
/**
 * The inline script a page's head carries so the page opens in its look,
 * and its foot folded or open, before anything paints: the visitor's saved
 * look, otherwise the system's (on the docs, TypeDoc's saved look between
 * the two); the foot folded where this browser kept the fold.
 */
export declare function siteLookScript(page: SiteHeaderPage): string;
/** The skip link, the first stop of the tab order, placed before the header. */
export declare function siteSkipHtml(target: string): string;
/**
 * The header's HTML. `page` is `landing`, `about`, `faq`, `contact`, `sim` or
 * `docs`; `current` is the dashboard's open tab on /sim.
 */
export declare function siteHeaderHtml(options: {
  page: SiteHeaderPage;
  current?: SiteHeaderTab | null;
  /** A query every tab's address keeps, such as `replay=<id>` for the saved run the page is on. */
  keep?: string;
}): string;

/** How a page takes the header's presses into its own state. */
export interface SiteHeaderHooks {
  /** A tab key or a menu row for a tab was pressed; the page shows the tab. */
  onTab?(tab: SiteHeaderTab): void;
  /** The address each tab key and menu row links to. */
  tabHref?(tab: SiteHeaderTab): string;
  /** How it works was pressed; `anchor` is the key the card stands under and returns focus to. */
  onHowItWorks?(anchor: HTMLElement): void;
  /** The look switch was pressed; the page sets the look. */
  onLook?(to: 'light' | 'dark'): void;
  /** Called before More opens; false keeps it closed. */
  onMenuOpen?(): boolean | void;
  /** Whether More's menu lists Chat; read when the header mounts and on each `update`. An open Chat tab keeps its row. */
  showChat?(): boolean;
}

/** A mounted header. */
export interface SiteHeaderHandle {
  /** The MORE key. */
  readonly more: HTMLButtonElement;
  /** The row's slot for a page's own actions, such as the dashboard's run actions. */
  readonly slot: HTMLElement;
  /** Updates the open tab, each tab key's address and whether More's menu lists Chat. */
  update(next: { current?: SiteHeaderTab | null }): void;
  /** Closes the menu, with focus back on MORE when `restoreFocus` is true. */
  close(restoreFocus?: boolean): void;
  /** Removes the header's listeners and timers. */
  destroy(): void;
}

/**
 * Gives a header its behaviour: the fold, MORE and its menu, the look
 * switch, How it works, the skip link and the mark's breath.
 * `hooks` lets a page take tab changes, How it works and the look into its
 * own state; without them the header's links are plain links and the look
 * switch sets the look itself.
 */
export declare function mountSiteHeader(bar: HTMLElement, hooks?: SiteHeaderHooks): SiteHeaderHandle;

/**
 * Whether a page's foot opens folded: a fold this browser kept on any page
 * wins; with none kept the dashboard's foot (`dashboard` true) starts folded
 * and every other page's opens. Where the browser refuses its storage the
 * foot stands open.
 */
export declare function footStartsFolded(dashboard: boolean): boolean;

/** A mounted foot. */
export interface SiteFootHandle {
  /** Removes the foot's listeners and observers. */
  destroy(): void;
}

/**
 * Gives the page's foot its keys: Hide foot and Show links, kept for every
 * page where the browser allows it, and Earlier and Later at the ends of its
 * row of links while the row is wider than the foot.
 */
export declare function mountSiteFoot(foot: HTMLElement): SiteFootHandle;
