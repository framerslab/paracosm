/**
 * The 240 IPIP-HEXACO items: 24 facet scales of 10, with the keying the
 * International Personality Item Pool prints beside them. The items are in
 * the public domain and stand here word for word, in the page's order.
 *
 * The scales measure constructs similar to those of the HEXACO-PI. They
 * are not the HEXACO-PI-R, and no item of that inventory is here.
 *
 * Source: https://ipip.ori.org/newHEXACO_PI_key.htm
 *
 * @module paracosm/engine/conversation-twin/ipip-hexaco-240
 */

import { ACCURACY_5 } from './answer-scales.js';
import { IPIP_HEXACO_KEY } from './sources.js';
import type { HexacoDomainId, Inventory, ItemKeying, TraitDomain, TraitFacet, TraitItem } from './types.js';

/** One facet scale as the source page lists it: plus-keyed items, then minus-keyed. */
interface FacetKey extends TraitFacet {
  domain: HexacoDomainId;
  plus: readonly string[];
  minus: readonly string[];
}

/** The six domains, in the order and with the letters the source uses. */
export const HEXACO_DOMAINS: readonly (TraitDomain & { id: HexacoDomainId })[] = [
  { id: 'honestyHumility', code: 'H', name: 'Honesty-Humility' },
  { id: 'emotionality', code: 'E', name: 'Emotionality' },
  { id: 'extraversion', code: 'X', name: 'Extraversion' },
  { id: 'agreeableness', code: 'A', name: 'Agreeableness' },
  { id: 'conscientiousness', code: 'C', name: 'Conscientiousness' },
  { id: 'openness', code: 'O', name: 'Openness to Experience' },
];

const FACET_KEYS: readonly FacetKey[] = [
  {
    domain: 'honestyHumility',
    id: 'sincerity',
    code: 'H:Sinc',
    name: 'Sincerity',
    plus: [
      "Don't pretend to be more than I am.",
    ],
    minus: [
      'Use flattery to get ahead.',
      'Tell other people what they want to hear so that they will do what I want them to do.',
      'Put on a show to impress people.',
      'Switch my loyalties when I feel like it.',
      'Play a role in order to impress people.',
      'Pretend to be concerned for others.',
      'Act like different people in different situations.',
      'Find it necessary to please the people who have power.',
      'Let people push me around to help them feel important.',
    ],
  },
  {
    domain: 'honestyHumility',
    id: 'fairness',
    code: 'H:Fair',
    name: 'Fairness',
    plus: [
      "Would never take things that aren't mine.",
      'Would never cheat on my taxes.',
      'Return extra change when a cashier makes a mistake.',
      'Would feel very badly for a long time if I were to steal from someone.',
      'Try to follow the rules.',
    ],
    minus: [
      'Admire a really clever scam.',
      'Cheat to get ahead.',
      'Steal things.',
      'Cheat on people who have trusted me.',
      'Would not regret my behavior if I were to take advantage of someone impulsively.',
    ],
  },
  {
    domain: 'honestyHumility',
    id: 'greedAvoidance',
    code: 'H:Gree',
    name: 'Greed Avoidance',
    plus: [
      'Would not enjoy being a famous celebrity.',
      "Don't strive for elegance in my appearance.",
    ],
    minus: [
      'Love luxury.',
      'Have a strong need for power.',
      'Seek status.',
      'Am mainly interested in money.',
      'Wish to stay young forever.',
      'Try to impress others.',
      'Prefer to eat at expensive restaurants.',
      'Am out for my own personal gain.',
    ],
  },
  {
    domain: 'honestyHumility',
    id: 'modesty',
    code: 'H:Mode',
    name: 'Modesty',
    plus: [
      "Don't think that I'm better than other people.",
      'See myself as an average person.',
      'Am just an ordinary person.',
      'Consider myself an average person.',
    ],
    minus: [
      'Would like to have more power than other people.',
      'Believe that I am better than others.',
      'Like to attract attention.',
      'Am more capable than most others.',
      'Am likely to show off if I get the chance.',
      'Boast about my virtues.',
    ],
  },
  {
    domain: 'emotionality',
    id: 'fearfulness',
    code: 'E:Fear',
    name: 'Fearfulness',
    plus: [
      'Am a physical coward.',
      'Begin to panic when there is danger.',
      'Would fear walking in a high-crime part of a city.',
      'Tremble in dangerous situations.',
      'Would never go riding down a stretch of rapids in a canoe.',
    ],
    minus: [
      'Like to do frightening things.',
      'Face danger confidently.',
      'Love dangerous situations.',
      'Would be good at rescuing people from a burning building.',
      'Am willing to take risks.',
    ],
  },
  {
    domain: 'emotionality',
    id: 'anxiety',
    code: 'E:Anxi',
    name: 'Anxiety',
    plus: [
      'Often worry about things that turn out to be unimportant.',
      'Worry about things.',
      'Get stressed out easily.',
      'Get upset by unpleasant thoughts that come into my mind.',
      'Panic easily.',
    ],
    minus: [
      'Rarely worry.',
      'Rarely feel depressed.',
      'Am not easily disturbed by events.',
      'Remain calm under pressure.',
      "Don't worry about things that have already happened.",
    ],
  },
  {
    domain: 'emotionality',
    id: 'dependence',
    code: 'E:Depe',
    name: 'Dependence',
    plus: [
      'Need reassurance.',
      'Let myself be influenced by others.',
      'Need the approval of others.',
      'Need protection.',
      'Often need help.',
      'Show my sadness.',
      'Suspect that my facial expressions give me away when I feel sad.',
      'Seek support.',
      "Can't do without the company of others.",
      'Want to be liked.',
    ],
    minus: [],
  },
  {
    domain: 'emotionality',
    id: 'sentimentality',
    code: 'E:Sent',
    name: 'Sentimentality',
    plus: [
      "Feel others' emotions.",
      'Immediately feel sad when hearing of an unhappy event.',
      'Cry during movies.',
      'Am sensitive to the needs of others.',
      "Am deeply moved by others' misfortunes.",
    ],
    minus: [
      'Rarely cry during sad movies.',
      'Seldom feel weepy while reading the sad part of a story.',
      'Am seldom bothered by the apparent suffering of strangers.',
      "Don't understand people who get emotional.",
      'Seldom get emotional.',
    ],
  },
  {
    domain: 'extraversion',
    id: 'expressiveness',
    code: 'X:Expr',
    name: 'Expressiveness',
    plus: [
      'Talk a lot.',
      'Am never at a loss for words.',
      'Am the life of the party.',
      "Tell people about it when I'm irritated.",
      'Have an intense, boisterous laugh.',
    ],
    minus: [
      "Don't talk a lot.",
      "Don't like to draw attention to myself.",
      'Say little.',
      'Bottle up my feelings.',
      'Speak softly.',
    ],
  },
  {
    domain: 'extraversion',
    id: 'socialBoldness',
    code: 'X:SocB',
    name: 'Social Boldness',
    plus: [
      'Am good at making impromptu speeches.',
      "Don't mind being the center of attention.",
      'Feel comfortable around people.',
      'Have leadership abilities.',
      'Have a strong personality.',
    ],
    minus: [
      'Would be afraid to give a speech in public.',
      'Keep in the background.',
      'Find it difficult to approach others.',
      'Hate being the center of attention.',
      'Have little to say.',
    ],
  },
  {
    domain: 'extraversion',
    id: 'sociability',
    code: 'X:Soci',
    name: 'Sociability',
    plus: [
      'Usually like to spend my free time with people.',
      'Talk to a lot of different people at parties.',
      'Love to chat.',
      'Make friends easily.',
      'Enjoy being part of a group.',
    ],
    minus: [
      'Seem to derive less enjoyment from interacting with people than others do.',
      'Rarely enjoy being with people.',
      'Would not enjoy a job that involves a lot of social interaction.',
      'Am hard to get to know.',
      'Keep others at a distance.',
    ],
  },
  {
    domain: 'extraversion',
    id: 'liveliness',
    code: 'X:Live',
    name: 'Liveliness',
    plus: [
      'Maintain high energy throughout the day.',
      'Have great stamina.',
      'Am usually active and full of energy.',
      'Smile a lot.',
      'Feel healthy and vibrant most of the time.',
      'Laugh a lot.',
      'Feel that I have a lot of inner strength.',
      'Have a lot of fun.',
    ],
    minus: [
      'Tire out quickly.',
      'Often feel blue.',
    ],
  },
  {
    domain: 'agreeableness',
    id: 'forgiveness',
    code: 'A:Forg',
    name: 'Forgiveness',
    plus: [
      'Love my enemies.',
      'Try to forgive and forget.',
      'Am inclined to forgive others.',
      'Am nice to people I should be angry at.',
    ],
    minus: [
      'Find it hard to forgive others.',
      'Hold a grudge.',
      'Get back at people who insult me.',
      'Get even with others.',
      'Distrust people.',
      "Feel that most people can't be trusted.",
    ],
  },
  {
    domain: 'agreeableness',
    id: 'gentleness',
    code: 'A:Gent',
    name: 'Gentleness',
    plus: [
      'Rarely complain.',
      'Take things as they come.',
      'Accept people as they are.',
      'Have a good word for everyone.',
    ],
    minus: [
      "Become frustrated and angry with people when they don't live up to my expectations.",
      'Am quick to judge others.',
      'Find fault with everything.',
      'Speak ill of others.',
      'Have a sharp tongue.',
      "Criticize others' shortcomings.",
    ],
  },
  {
    domain: 'agreeableness',
    id: 'flexibility',
    code: 'A:Flex',
    name: 'Flexibility',
    plus: [
      'Adjust easily.',
      'Am good at taking advice.',
    ],
    minus: [
      'When interacting with a group of people, am often bothered by at least one of them.',
      'React strongly to criticism.',
      'Get upset if others change the way that I have arranged things.',
      'Am hard to convince.',
      "Am annoyed by others' mistakes.",
      "Can't stand being contradicted.",
      'Am hard to satisfy.',
      'Am hard to reason with.',
    ],
  },
  {
    domain: 'agreeableness',
    id: 'patience',
    code: 'A:Pati',
    name: 'Patience',
    plus: [
      'Find that it takes a lot to make me feel angry at someone.',
      'Rarely feel angry with people.',
      'Am usually a patient person.',
      'Rarely get irritated.',
      'Seldom get mad.',
    ],
    minus: [
      'Am easily annoyed.',
      'Get angry easily.',
      'Get irritated easily.',
      'Lose my temper.',
      'Get upset easily.',
    ],
  },
  {
    domain: 'conscientiousness',
    id: 'organization',
    code: 'C:Orga',
    name: 'Organization',
    plus: [
      'Keep things tidy.',
      'Get chores done right away.',
      'Like order.',
      'Like to tidy up.',
      'Want everything to be "just right."',
    ],
    minus: [
      'Leave a mess in my room.',
      'Leave my belongings around.',
      "Don't finish the things that I start.",
      'Often forget to put things back in their proper place.',
      'Am not bothered by disorder.',
    ],
  },
  {
    domain: 'conscientiousness',
    id: 'diligence',
    code: 'C:Dili',
    name: 'Diligence',
    plus: [
      'Push myself very hard to succeed.',
      'Get started quickly on doing a job.',
      'Am exacting in my work.',
      'Work hard.',
      'Complete tasks successfully.',
    ],
    minus: [
      'Do just enough work to get by.',
      'Stop when work becomes too difficult.',
      'Do too little work.',
      'Hang around doing nothing.',
      'Quickly lose interest in the tasks I start.',
    ],
  },
  {
    domain: 'conscientiousness',
    id: 'perfectionism',
    code: 'C:Perf',
    name: 'Perfectionism',
    plus: [
      'Pay attention to details.',
      'Continue until everything is perfect.',
      'Have an eye for detail.',
      'Want every detail taken care of.',
      'Dislike imperfect work.',
      'Want everything to add up perfectly.',
      'Detect mistakes.',
      'Demand quality.',
    ],
    minus: [
      'Pay too little attention to details.',
      'Prefer to just let things happen.',
    ],
  },
  {
    domain: 'conscientiousness',
    id: 'prudence',
    code: 'C:Prud',
    name: 'Prudence',
    plus: [
      'Avoid mistakes.',
      'Make plans and stick to them.',
      'Do things according to a plan.',
    ],
    minus: [
      'Jump into things without thinking.',
      'Do things without thinking of the consequences.',
      'Make rash decisions.',
      'Act impulsively when something is bothering me.',
      'Make careless mistakes.',
      "Don't know why I do some of the things I do.",
      'Make a fool of myself.',
    ],
  },
  {
    domain: 'openness',
    id: 'aestheticAppreciation',
    code: 'O:AesA',
    name: 'Aesthetic Appreciation',
    plus: [
      'Believe in the importance of art.',
      'Get deeply immersed in music.',
      'See beauty in things that others might not notice.',
      'Enjoy feeling "close to the earth."',
      'Have read the great literary classics.',
    ],
    minus: [
      'Do not like art.',
      'Seldom notice the emotional aspects of paintings and pictures.',
      'Do not like poetry.',
      'Do not like concerts.',
      'Do not enjoy watching dance performances.',
    ],
  },
  {
    domain: 'openness',
    id: 'inquisitiveness',
    code: 'O:Inqu',
    name: 'Inquisitiveness',
    plus: [
      'Am interested in science.',
      'Would love to explore strange places.',
      'Enjoy intellectual games.',
      'Love to read challenging material.',
      'Find political discussions interesting.',
      'Have a rich vocabulary.',
    ],
    minus: [
      "Don't know much about history.",
      'Avoid difficult reading material.',
      "Don't bother worrying about political and social problems.",
      'Will not probe deeply into a subject.',
    ],
  },
  {
    domain: 'openness',
    id: 'creativity',
    code: 'O:Crea',
    name: 'Creativity',
    plus: [
      'Have a vivid imagination.',
      'Come up with something new.',
      'Carry the conversation to a higher level.',
      'Am full of ideas.',
      'Love to think up new ways of doing things.',
      'Have excellent ideas.',
    ],
    minus: [
      'Do not have a good imagination.',
      'Have difficulty imagining things.',
      'Have trouble guessing how others will react.',
      'Seldom experience sudden intuitive insights.',
    ],
  },
  {
    domain: 'openness',
    id: 'unconventionality',
    code: 'O:Unco',
    name: 'Unconventionality',
    plus: [
      'Am considered to be kind of eccentric.',
      'Know that my ideas sometimes surprise people.',
      'Do things that others find strange.',
      'Rebel against authority.',
      'Swim against the current.',
    ],
    minus: [
      'Would hate to be considered odd or strange.',
      'Enjoy being thought of as a normal "mainstream" person.',
      'Like to be viewed as proper and conventional.',
      'Like to be thought of as a normal kind of person.',
      'Try to avoid complex people.',
    ],
  },
];

/** Items of one facet, numbered as printed: `H-Sinc-01` is the first Sincerity item. */
function facetItems(facet: FacetKey): TraitItem[] {
  const item = (text: string, keyed: ItemKeying, index: number): TraitItem => ({
    id: `${facet.code.replace(':', '-')}-${String(index + 1).padStart(2, '0')}`,
    text,
    scale: ACCURACY_5,
    source: { instrument: 'IPIP-HEXACO', item: facet.code, ...IPIP_HEXACO_KEY },
    label: 'validated',
    adapted: false,
    licence: 'public domain',
    keyed,
    domain: facet.domain,
    facet: facet.id,
  });
  return [
    ...facet.plus.map((text, index) => item(text, '+', index)),
    ...facet.minus.map((text, index) => item(text, '-', facet.plus.length + index)),
  ];
}

/**
 * The trait inventory of a conversation twin: 240 items rated for how
 * accurately they describe the respondent, 1 to 5. A facet is the mean of
 * its 10 items after the minus-keyed ones are reversed; a domain is the
 * mean of its four facets.
 */
export const IPIP_HEXACO_240: Inventory = {
  id: 'ipip-hexaco-240',
  name: 'IPIP-HEXACO',
  source: IPIP_HEXACO_KEY,
  scale: ACCURACY_5,
  domains: HEXACO_DOMAINS,
  facets: FACET_KEYS.map(({ domain, id, code, name }) => ({ domain, id, code, name })),
  items: FACET_KEYS.flatMap(facetItems),
};
