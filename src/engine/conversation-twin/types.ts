/**
 * Shapes of the item banks, questionnaires and norm tables behind a
 * conversation twin. Data modules in this folder hold the values; this
 * module holds only the shapes and the two closed lists an item's label
 * and licence are drawn from.
 *
 * @module paracosm/engine/conversation-twin/types
 */

/**
 * The only licences an item may ship under.
 *
 * - `own wording`: written for this package.
 * - `public domain`: an item of the International Personality Item Pool
 *   (https://ipip.ori.org/).
 * - `CC BY 4.0`: from an article under Creative Commons Attribution 4.0
 *   (https://creativecommons.org/licenses/by/4.0/). The credit is the
 *   item's `source`; the change is noted in its `adapted`.
 * - `cited; permission not confirmed`: printed in a journal or another
 *   primary source that carries no licence statement for its items.
 */
export const ITEM_LICENCES = [
  'own wording',
  'public domain',
  'CC BY 4.0',
  'cited; permission not confirmed',
] as const;

/** One of {@link ITEM_LICENCES}. */
export type ItemLicence = (typeof ITEM_LICENCES)[number];

/**
 * What is known about the instrument an item comes from. The label
 * describes the source instrument as studied in people. It says nothing
 * about an adapted wording, or about a model that answers the item.
 *
 * - `validated`: the source scale has published reliability or factor
 *   evidence.
 * - `published`: printed in a primary source without such evidence.
 * - `ad hoc`: written for this package; no instrument covers the point.
 */
export const ITEM_LABELS = ['validated', 'published', 'ad hoc'] as const;

/** One of {@link ITEM_LABELS}. */
export type ItemLabel = (typeof ITEM_LABELS)[number];

/** Stands in item texts where the name of the agent under discussion goes. */
export const AGENT_NAME_SLOT = '[Name]';

/** A published source, as a reader would cite it, and where it was read. */
export interface SourceRef {
  /** Authors, year, title and place of publication. */
  citation: string;
  /** Address of the page or paper. */
  url: string;
}

/** Where one item comes from. */
export interface ItemSource extends SourceRef {
  /** Name of the instrument, or `own wording` when there is none. */
  instrument: string;
  /** The item's number, code or name in that instrument. */
  item?: string;
  /** The instrument's own wording. Present on every adapted item. */
  wording?: string;
}

/** A numeric answer scale, both ends included. */
export interface RatingScale {
  kind: 'rating';
  min: number;
  max: number;
  /** Words printed beside a point, by that point. Both ends always have one. */
  anchors: Readonly<Record<number, string>>;
}

/** An answer in the respondent's own words. */
export interface TextScale {
  kind: 'text';
  /**
   * The most sentences the person is asked for. A longer answer is kept as it
   * was given: no count of sentences is sure enough to refuse one by.
   */
  maxSentences: number;
}

/** How an item is answered. */
export type ItemScale = RatingScale | TextScale;

/**
 * Direction of a rated item. `-` means the answer is reversed
 * (`min + max - answer`) before it enters a scale score.
 */
export type ItemKeying = '+' | '-';

/** One question or statement, with everything needed to credit it. */
export interface Item {
  /** Unique across every bank in the package. Never names an instrument. */
  id: string;
  /** The text as asked. {@link AGENT_NAME_SLOT} marks the agent's name. */
  text: string;
  scale: ItemScale;
  source: ItemSource;
  label: ItemLabel;
  /** `false` for the source's own wording, otherwise what was changed. */
  adapted: false | string;
  licence: ItemLicence;
  /** `none` only for an answer in words. */
  keyed: ItemKeying | 'none';
}

/** The six HEXACO domains, spelled as `hexacoModel` spells its axes. */
export type HexacoDomainId =
  | 'honestyHumility'
  | 'emotionality'
  | 'extraversion'
  | 'agreeableness'
  | 'conscientiousness'
  | 'openness';

/** A domain of an inventory. */
export interface TraitDomain {
  id: string;
  /** Letter the source uses. */
  code: string;
  name: string;
}

/** A facet within a domain. */
export interface TraitFacet extends TraitDomain {
  /** Id of the domain the facet belongs to. */
  domain: string;
}

/** An inventory item: always rated, always keyed to one domain. */
export interface TraitItem extends Item {
  scale: RatingScale;
  keyed: ItemKeying;
  /** Id of the domain the item scores on. */
  domain: string;
  /** Id of the facet, for an inventory whose items are written by facet. */
  facet?: string;
  /** For an observer-form item: id of the first-person item it was turned from. */
  from?: string;
}

/** The trait instruments the package ships. */
export type InventoryId = 'ipip-hexaco-240' | 'mini-ipip-20' | 'trait-observer-v1';

/** A set of trait items with the domains and facets they score on. */
export interface Inventory {
  id: InventoryId;
  name: string;
  source: SourceRef;
  scale: RatingScale;
  domains: readonly TraitDomain[];
  /** Empty when the inventory scores domains straight from its items. */
  facets: readonly TraitFacet[];
  items: readonly TraitItem[];
}

/** A published conversion of a scale's mean to a figure out of 100. */
export interface PercentConversion {
  /** The converted score is `mean / divisor * 100`. */
  divisor: number;
  source: SourceRef;
}

/** A multi-item score: which items it averages and in which direction. */
export interface ScaleKey {
  id: string;
  name: string;
  /** Lowest answer on the items' shared scale, needed to reverse an item. */
  min: number;
  /** Highest answer on the items' shared scale. */
  max: number;
  items: readonly { id: string; keyed: ItemKeying }[];
  percent?: PercentConversion;
}

/** A score that is one answer minus an earlier one. */
export interface ChangeScore {
  id: string;
  name: string;
  /** Id of the earlier item. */
  before: string;
  /** Id of the later item. */
  after: string;
}

/**
 * One item asked twice, word for word. The absolute difference between the
 * two answers estimates the respondent's own answering error.
 */
export interface RepeatRule {
  /** Id the second answer is recorded under. */
  id: string;
  /** Ids of the items one is drawn from. */
  from: readonly string[];
  source: SourceRef;
}

/** The questionnaires the package ships. */
export type QuestionnaireId = 'session-v1' | 'end-v1';

/** A questionnaire about one conversation, or about all of them. */
export interface Questionnaire {
  id: QuestionnaireId;
  name: string;
  /** Asked before the conversation starts. */
  before: readonly Item[];
  /** Asked after it, in an order the caller's seed decides. */
  items: readonly Item[];
  scales: readonly ScaleKey[];
  changes: readonly ChangeScore[];
  repeat?: RepeatRule;
}

/** A scale's published statistics in one sample. */
export interface ScaleNorm {
  mean: number;
  sd: number;
  /** Internal-consistency reliability, when the source prints one. */
  alpha?: number;
  /** Mean correlation between the scale's items, when the source prints one. */
  meanInterItemR?: number;
}

/** A published correlation between two domains. */
export interface DomainCorrelation {
  a: string;
  b: string;
  r: number;
}

/** Published means, standard deviations and correlations of an inventory. */
export interface NormTable {
  /** Name a twin's `traitScale.norm` refers to. */
  id: string;
  instrument: InventoryId;
  source: SourceRef;
  /** The numbered tables of the source the figures were copied from. */
  tables: { descriptives: string; reliability?: string; correlations?: string };
  sample: { description: string; n: number };
  /** Ends of the answer scale the means are on. */
  scale: { min: number; max: number };
  /** By domain id. */
  domains: Readonly<Record<string, ScaleNorm>>;
  /** By facet id. Empty when the source prints no facet figures. */
  facets: Readonly<Record<string, ScaleNorm>>;
  /** Every pair of domains once, or empty when the source prints none. */
  correlations: readonly DomainCorrelation[];
}

/** A published difference between women and men on one trait. */
export interface SexDifference {
  /** Domain id the difference is about. */
  trait: string;
  /** Instrument it was measured with. */
  instrument: string;
  source: SourceRef;
  table: string;
  sample: string;
  women: { mean: number; sd: number; n: number };
  men: { mean: number; sd: number; n: number };
  /** Cohen's d as printed: positive when women score higher. */
  d: number;
}

/** The checks a trait fidelity report prints a published figure beside. */
export type AnchoredStatistic =
  | 'alpha'
  | 'spearmanRho'
  | 'convergentMinusDiscriminant'
  | 'desirabilitySkew'
  | 'structure'
  | 'retest';

/** A figure from the literature a report prints beside its own. */
export interface PublishedAnchor {
  statistic: AnchoredStatistic;
  value: number;
  /** What the figure is, in whom or what, in the source's terms. */
  meaning: string;
  source: SourceRef;
}
