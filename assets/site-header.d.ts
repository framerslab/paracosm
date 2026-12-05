/** Types of assets/site-header.js, the one header of every page Paracosm serves. */

/** A page the header stands over: the landing page, the About, FAQ, Contact, Privacy and Terms pages, the dashboard, the API docs, a missing page or an email link. */
export type SiteHeaderPage = 'landing' | 'about' | 'faq' | 'contact' | 'privacy' | 'terms' | 'sim' | 'docs' | 'not-found' | 'unsubscribe';

/** A dashboard tab. */
export type SiteHeaderTab = 'quickstart' | 'sim' | 'reports' | 'studio' | 'viz' | 'chat' | 'library' | 'settings' | 'about';

/** A package link under the MORE menu's rule. */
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

/** The header's words. */
export declare const HEADER_WORDS: Readonly<{
  skip: string;
  home: string;
  sections: string;
  more: string;
  howItWorks: string;
  switchToLight: string;
  switchToDark: string;
  lookNotKept: string;
  previous: string;
  next: string;
  github: string;
  githubName: string;
}>;
/** The repository, which the GitHub key opens. */
export declare const GITHUB_HREF: string;
/** The AgentOS website and blog links used in the header and footer. */
export declare const AGENTOS_HREF: string;
export declare const BLOG_HREF: string;
/** A link in More: a page of the site, or a section of the landing page. */
export interface SiteHeaderSection {
  /** The key's name in the markup (`data-section`). */
  readonly id: 'about' | 'features' | 'faq';
  /** The key's word. */
  readonly label: string;
  /** The page it opens, for About and FAQ. */
  readonly href?: string;
  /** The section's place on the landing page, as a hash, for Features. */
  readonly hash?: string;
  /** The line under its name, if any. */
  readonly description?: string;
}
/** The first links in More, in order: About and FAQ open their pages, Features its landing page section. */
export declare const SECTION_KEYS: readonly SiteHeaderSection[];
/** A key's address: its page, or its landing page section, the hash alone on the landing page itself. */
export declare function sectionHref(page: SiteHeaderPage, section: SiteHeaderSection): string;
/**
 * The event a press of the GitHub key sends on the document, with
 * `detail.from` set to `header`. Each page counts it through its own
 * consent-aware analytics.
 */
export declare const GITHUB_EVENT: string;
/**
 * The event a press of About, Features or FAQ sends from More, with `detail.id` the section's name.
 */
export declare const SECTION_EVENT: string;
/** The GitHub mark, drawn in the page's own HTML and hidden from a screen reader. */
export declare function githubMarkSvg(): string;
/** Each dashboard tab's name, as the header and its MORE menu show it. */
export declare const TAB_NAMES: Readonly<Record<SiteHeaderTab, string>>;
/** The line under each section's name in the MORE menu. */
export declare const MORE_TAB_LINES: Readonly<Record<'studio' | 'viz' | 'chat' | 'library' | 'settings', string>>;
/** The package's links under the MORE menu's rule, each with its line. */
export declare const PACKAGE_LINKS: readonly SiteHeaderLink[];
/** The three tabs the row shows as keys, in order. */
export declare const ROW_TABS: readonly ['quickstart', 'sim', 'reports'];
/** The dashboard tabs in More, in order. */
export declare const MENU_TABS: readonly ['studio', 'viz', 'chat', 'library', 'settings'];
/** The fold steps, from wide to narrow. Step n hides what steps 1 to n name. */
export declare const FOLD_STEPS: readonly string[];
/** The default address of a dashboard tab. About is the site's About page. */
export declare function tabHref(tab: SiteHeaderTab): string;
/** The orbit mark, drawn in the page's own HTML and hidden from a screen reader. */
export declare function markSvg(): string;
/**
 * The inline script a page's head carries so the page opens in its look
 * before anything paints: the visitor's saved look, otherwise the system's
 * (on the docs, TypeDoc's saved look between the two).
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
  /** Whether the menu lists Chat. */
  showChat?(): boolean;
}

/** A mounted header. */
export interface SiteHeaderHandle {
  /** The MORE key. */
  readonly more: HTMLButtonElement;
  /** The row's slot for a page's own actions, such as the dashboard's run actions. */
  readonly slot: HTMLElement;
  /** Updates the open tab. */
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
