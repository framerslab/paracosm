/** Types of assets/site-header.js, the one header of every page Paracosm serves. */

/** A page the header stands over: the landing page, the About, FAQ and Contact pages, the dashboard or the API docs. */
export type SiteHeaderPage = 'landing' | 'about' | 'faq' | 'contact' | 'sim' | 'docs';

/** A dashboard tab. */
export type SiteHeaderTab = 'quickstart' | 'sim' | 'reports' | 'studio' | 'viz' | 'chat' | 'library' | 'settings' | 'about';

/** The visitor's state, in its full form and the short form a narrow row shows. */
export interface SiteHeaderState {
  /** The full words, from 1,024 px. */
  long: string;
  /** The short words a narrower row shows. */
  short: string;
}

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
  statusLine: string;
  previous: string;
  next: string;
  github: string;
  githubName: string;
}>;
/** The repository, which the GitHub key and MORE's GitHub link open. */
export declare const GITHUB_HREF: string;
/** A key the row carries after its tabs: a page of the site, or a section of the landing page. */
export interface SiteHeaderSection {
  /** The key's name in the markup (`data-section`). */
  readonly id: 'about' | 'features' | 'faq';
  /** The key's word. */
  readonly label: string;
  /** The page it opens, for About and FAQ. */
  readonly href?: string;
  /** The section's place on the landing page, as a hash, for Features. */
  readonly hash?: string;
}
/** The keys the row carries after its tabs, in order: About and FAQ open their pages, Features its landing page section. */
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
 * The event a press of About, Features or FAQ sends on the document, in the
 * row or in MORE's menu, with `detail.id` the section's name.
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
/** A site page MORE's menu lists after About. */
export interface SiteHeaderSitePage {
  /** The page the header names it by. */
  readonly page: 'faq' | 'contact';
  /** Its name in the menu and on MORE while it is open. */
  readonly label: string;
  /** Its address. */
  readonly href: string;
  /** The line under its name. */
  readonly description: string;
}
/** The site's own pages MORE's menu lists after About: the FAQ and Contact pages. */
export declare const SITE_PAGES: readonly SiteHeaderSitePage[];
/** The visitor's state when a provider key saved in this browser pays for runs. */
export declare const OWN_KEYS: Readonly<SiteHeaderState>;
/** The visitor's state on a server that runs on its own keys: the key to Settings' API key form. */
export declare const SERVER_KEYS: Readonly<SiteHeaderState>;
/** The visitor's state once the hosted demo's free run for the day is used. */
export declare const NO_FREE_RUNS: Readonly<SiteHeaderState>;
/** The visitor's state for a positive count of free runs left today. */
export declare function freeRuns(remaining: number): SiteHeaderState;
/** Whether a state is one of the hosted demo's free-run states, which carry the status's second line. */
export declare function isFreeDemoState(state: SiteHeaderState | null | undefined): boolean;
/** Where the status leads: the demo's Settings, at the key field. */
export declare const STATUS_HREF: string;
/**
 * Whether this browser holds an OpenAI or Anthropic key the visitor saved in
 * Settings (`paracosm:keyOverrides` in the tab's session storage, or the
 * local copy of an earlier release), read as the dashboard reads it: a blank
 * or masked value is no key. It never returns or reads out the key's value.
 */
export declare function hasSavedProviderKey(win: Window): boolean;
/** The three tabs the row shows as keys, in order. */
export declare const ROW_TABS: readonly ['quickstart', 'sim', 'reports'];
/** The six sections the MORE menu holds, in order: About is the site's About page, listed while the row has folded its key. */
export declare const MENU_TABS: readonly ['studio', 'viz', 'chat', 'library', 'settings', 'about'];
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
 * `docs`; `current` is the dashboard's open tab on /sim; `status` the
 * visitor's state, or null while it is unknown.
 */
export declare function siteHeaderHtml(options: {
  page: SiteHeaderPage;
  current?: SiteHeaderTab | null;
  status?: SiteHeaderState | null;
}): string;

/** How a page takes the header's presses into its own state. */
export interface SiteHeaderHooks {
  /** A tab key or a menu row for a tab was pressed; the page shows the tab. */
  onTab?(tab: SiteHeaderTab): void;
  /** The address each tab key and menu row links to. */
  tabHref?(tab: SiteHeaderTab): string;
  /** How it works was pressed; `anchor` is the key the card stands under and returns focus to. */
  onHowItWorks?(anchor: HTMLElement): void;
  /**
   * The key How it works stands for changed: How it works where the row
   * shows it, else MORE, whose menu holds it. Called when the header mounts
   * and whenever the fold moves How it works in or out of the row, so the
   * card returns focus to a key a person can see.
   */
  onHowKey?(key: HTMLElement): void;
  /** The look switch was pressed; the page sets the look. */
  onLook?(to: 'light' | 'dark'): void;
  /** The status was pressed; the page opens Settings at the key field. */
  onStatus?(): void;
  /** MORE's menu is about to open. */
  onMenuOpen?(): void;
  /** Whether the menu lists Chat. */
  showChat?(): boolean;
}

/** A mounted header. */
export interface SiteHeaderHandle {
  /** The MORE key. */
  readonly more: HTMLButtonElement;
  /** How it works in the row. */
  readonly how: HTMLElement;
  /** The row's slot for a page's own actions, such as the dashboard's run actions. */
  readonly slot: HTMLElement;
  /** Updates the open tab, the visitor's state and How it works's state. */
  update(next: { current?: SiteHeaderTab | null; status?: SiteHeaderState | null; howOpen?: boolean }): void;
  /** Closes the menu, with focus back on MORE when `restoreFocus` is true. */
  close(restoreFocus?: boolean): void;
  /** Removes the header's listeners and timers. */
  destroy(): void;
}

/**
 * Gives a header its behaviour: the fold, MORE and its menu, the look
 * switch, the status, How it works, the skip link and the mark's breath.
 * `hooks` lets a page take tab changes, How it works and the look into its
 * own state; without them the header's links are plain links and the look
 * switch sets the look itself.
 */
export declare function mountSiteHeader(bar: HTMLElement, hooks?: SiteHeaderHooks): SiteHeaderHandle;
