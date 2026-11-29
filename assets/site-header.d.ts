/** Types of assets/site-header.js, the one header of every page Paracosm serves. */

/** A dashboard tab. */
export type SiteHeaderTab = 'quickstart' | 'sim' | 'reports' | 'studio' | 'viz' | 'chat' | 'library' | 'settings' | 'about';

/** The visitor's state, in its full form and the short form a narrow row shows. */
export interface SiteHeaderState {
  long: string;
  short: string;
}

/** A package link under the MORE menu's rule. */
export interface SiteHeaderLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
  readonly description: string;
}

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
}>;
export declare const TAB_NAMES: Readonly<Record<SiteHeaderTab, string>>;
export declare const MORE_TAB_LINES: Readonly<Record<'studio' | 'viz' | 'chat' | 'library' | 'settings' | 'about', string>>;
export declare const PACKAGE_LINKS: readonly SiteHeaderLink[];
export declare const OWN_KEYS: Readonly<SiteHeaderState>;
export declare const SERVER_KEYS: Readonly<SiteHeaderState>;
export declare const NO_FREE_RUNS: Readonly<SiteHeaderState>;
export declare function freeRuns(remaining: number): SiteHeaderState;
export declare function isFreeDemoState(state: SiteHeaderState | null | undefined): boolean;
export declare const STATUS_HREF: string;
export declare const ROW_TABS: readonly ['quickstart', 'sim', 'reports'];
export declare const MENU_TABS: readonly ['studio', 'viz', 'chat', 'library', 'settings', 'about'];
export declare const FOLD_STEPS: readonly string[];
export declare function tabHref(tab: SiteHeaderTab): string;
export declare function markSvg(): string;
export declare function siteSkipHtml(target: string): string;
export declare function siteHeaderHtml(options: {
  page: 'landing' | 'sim' | 'docs';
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
  readonly more: HTMLButtonElement;
  readonly how: HTMLElement;
  readonly slot: HTMLElement;
  update(next: { current?: SiteHeaderTab | null; status?: SiteHeaderState | null; howOpen?: boolean }): void;
  close(restoreFocus?: boolean): void;
  destroy(): void;
}

export declare function mountSiteHeader(bar: HTMLElement, hooks?: SiteHeaderHooks): SiteHeaderHandle;
