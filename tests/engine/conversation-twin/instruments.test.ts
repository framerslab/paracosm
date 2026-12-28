import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_NAME_SLOT,
  EMOTIONALITY_SEX_DIFFERENCE_2009,
  FIDELITY_ANCHORS,
  IPIP_HEXACO_NORM_2007,
  ITEM_LICENCES,
  MINI_IPIP_NORM_2011,
  instruments,
  itemProblems,
} from '../../../src/engine/conversation-twin/index.js';
import type { Inventory, Item, Questionnaire } from '../../../src/engine/conversation-twin/index.js';
import { hexacoModel } from '../../../src/engine/traits/hexaco.js';

const { ipipHexaco240, miniIpip20, sessionQuestionnaireV1, endQuestionnaireV1, traitObserverV1 } = instruments;

/** Every item of a questionnaire, the ones asked before it included. */
function questionnaireItems(questionnaire: Questionnaire): Item[] {
  return [...questionnaire.before, ...questionnaire.items];
}

const BANKS: Record<string, readonly Item[]> = {
  ipipHexaco240: ipipHexaco240.items,
  miniIpip20: miniIpip20.items,
  sessionQuestionnaireV1: questionnaireItems(sessionQuestionnaireV1),
  endQuestionnaireV1: questionnaireItems(endQuestionnaireV1),
  traitObserverV1: traitObserverV1.items,
};
const ALL_ITEMS: readonly Item[] = Object.values(BANKS).flat();

/** Item counts by keying, `[plus, minus]`, of the items a test selects. */
function keyingOf(items: readonly Item[]): [number, number] {
  return [items.filter((i) => i.keyed === '+').length, items.filter((i) => i.keyed === '-').length];
}

describe('item provenance', () => {
  it('covers every instrument the package exports', () => {
    assert.deepEqual(Object.keys(BANKS).sort(), Object.keys(instruments).sort());
  });

  for (const [bank, items] of Object.entries(BANKS)) {
    it(`${bank}: every item carries its source, label, adaptation and licence`, () => {
      const faults = items.flatMap((item) => itemProblems(item).map((problem) => `${item.id} ${problem}`));
      assert.deepEqual(faults, []);
    });
  }

  it('gives every item an id of its own across all banks', () => {
    const ids = [...ALL_ITEMS.map((item) => item.id), sessionQuestionnaireV1.repeat?.id];
    assert.equal(new Set(ids).size, ids.length);
  });

  for (const field of ['source', 'label', 'adapted', 'licence'] as const) {
    it(`refuses an item without ${field}`, () => {
      const item: Partial<Item> = { ...sessionQuestionnaireV1.items[0] };
      delete item[field];
      const problems = itemProblems(item);
      assert.ok(
        problems.some((problem) => problem.startsWith(field)),
        `no problem names ${field}: ${JSON.stringify(problems)}`,
      );
    });
  }

  it('allows four licences and refuses any other', () => {
    assert.deepEqual(
      [...ITEM_LICENCES],
      ['own wording', 'public domain', 'CC BY 4.0', 'cited; permission not confirmed'],
    );
    for (const licence of ['CC BY-NC 4.0', 'CC BY-ND 4.0', 'research use only', '']) {
      const problems = itemProblems({ ...ipipHexaco240.items[0], licence });
      assert.ok(problems.some((problem) => problem.startsWith('licence')), `accepted ${JSON.stringify(licence)}`);
    }
  });

  it('refuses an adapted item that hides the wording it came from', () => {
    const item = sessionQuestionnaireV1.items[0];
    const { wording: _wording, ...source } = item.source;
    assert.deepEqual(
      itemProblems({ ...item, source }).map((problem) => problem.split(':')[0]),
      ['source.wording'],
    );
  });

  it('ships none of the four Honesty-Humility items of the Mini-IPIP6', () => {
    const texts = new Set(ALL_ITEMS.map((item) => item.text));
    for (const text of [
      'Feel entitled to more of everything.',
      'Deserve more things in life.',
      'Would like to be seen driving around in a very expensive car.',
      'Would get a lot of pleasure from owning expensive luxury goods.',
    ]) {
      assert.ok(!texts.has(text), text);
    }
  });

  it('marks the agent only by the name slot, and only in the questionnaires', () => {
    for (const item of ALL_ITEMS) {
      const marks = item.text.match(/\[[^\]]*\]/g) ?? [];
      assert.ok(marks.every((mark) => mark === AGENT_NAME_SLOT), `${item.id}: ${item.text}`);
    }
    const inventories: Inventory[] = [ipipHexaco240, miniIpip20, traitObserverV1];
    assert.ok(inventories.every((inventory) => inventory.items.every((i) => !i.text.includes(AGENT_NAME_SLOT))));
  });
});

describe('IPIP-HEXACO, 240 items', () => {
  // Plus-keyed and minus-keyed items per facet, counted on
  // https://ipip.ori.org/newHEXACO_PI_key.htm.
  const PUBLISHED_KEYING: Record<string, [number, number]> = {
    'H:Sinc': [1, 9],
    'H:Fair': [5, 5],
    'H:Gree': [2, 8],
    'H:Mode': [4, 6],
    'E:Fear': [5, 5],
    'E:Anxi': [5, 5],
    'E:Depe': [10, 0],
    'E:Sent': [5, 5],
    'X:Expr': [5, 5],
    'X:SocB': [5, 5],
    'X:Soci': [5, 5],
    'X:Live': [8, 2],
    'A:Forg': [4, 6],
    'A:Gent': [4, 6],
    'A:Flex': [2, 8],
    'A:Pati': [5, 5],
    'C:Orga': [5, 5],
    'C:Dili': [5, 5],
    'C:Perf': [8, 2],
    'C:Prud': [3, 7],
    'O:AesA': [5, 5],
    'O:Inqu': [6, 4],
    'O:Crea': [6, 4],
    'O:Unco': [5, 5],
  };

  it('has 24 facets of 10 items, four to each domain', () => {
    assert.equal(ipipHexaco240.items.length, 240);
    assert.equal(ipipHexaco240.facets.length, 24);
    for (const facet of ipipHexaco240.facets) {
      const items = ipipHexaco240.items.filter((item) => item.facet === facet.id);
      assert.equal(items.length, 10, facet.name);
      assert.ok(items.every((item) => item.domain === facet.domain), facet.name);
    }
    for (const domain of ipipHexaco240.domains) {
      assert.equal(ipipHexaco240.facets.filter((facet) => facet.domain === domain.id).length, 4, domain.name);
    }
  });

  it('keys each facet as published', () => {
    const keying = Object.fromEntries(
      ipipHexaco240.facets.map((facet) => [
        facet.code,
        keyingOf(ipipHexaco240.items.filter((item) => item.facet === facet.id)),
      ]),
    );
    assert.deepEqual(keying, PUBLISHED_KEYING);
  });

  it('holds the published items word for word, in the published order', () => {
    // SHA-256 of "facet code, keying, text" for the 240 rows of the page, tab
    // between fields and newline between rows. It moves with any character.
    const rows = ipipHexaco240.items.map((item) => [item.source.item, item.keyed, item.text].join('\t'));
    assert.equal(
      createHash('sha256').update(rows.join('\n')).digest('hex'),
      '52365c7820a4c6f470f443d90dfae31c0d39570ba790aad7f2376ac9486f83e5',
    );
  });

  it('names its domains as the HEXACO trait model names its axes', () => {
    assert.deepEqual(
      ipipHexaco240.domains.map((domain) => domain.id).sort(),
      hexacoModel.axes.map((axis) => axis.id).sort(),
    );
  });
});

describe('Mini-IPIP, 20 items', () => {
  it('scores and reverses the item numbers its source prints', () => {
    // Sibley et al. (2011), Appendix B, scoring instructions, without the
    // Honesty-Humility items 6, 12, 18 and 24.
    const printed: Record<string, number[]> = {
      extraversion: [1, 7, 19, 23],
      agreeableness: [2, 8, 14, 20],
      conscientiousness: [3, 10, 11, 22],
      neuroticism: [4, 15, 16, 17],
      openness: [5, 9, 13, 21],
    };
    const byDomain = Object.fromEntries(
      miniIpip20.domains.map((domain) => [
        domain.id,
        miniIpip20.items.filter((item) => item.domain === domain.id).map((item) => Number(item.source.item)),
      ]),
    );
    assert.deepEqual(byDomain, printed);
    assert.deepEqual(
      miniIpip20.items.filter((item) => item.keyed === '-').map((item) => Number(item.source.item)),
      [7, 8, 9, 11, 13, 15, 17, 19, 20, 21, 22],
    );
    assert.equal(miniIpip20.items.length, 20);
  });
});

describe('norm tables', () => {
  it('gives every domain and facet of the inventory a mean and a standard deviation', () => {
    assert.deepEqual(
      Object.keys(IPIP_HEXACO_NORM_2007.domains).sort(),
      ipipHexaco240.domains.map((domain) => domain.id).sort(),
    );
    assert.deepEqual(
      Object.keys(IPIP_HEXACO_NORM_2007.facets).sort(),
      ipipHexaco240.facets.map((facet) => facet.id).sort(),
    );
    assert.deepEqual(
      Object.keys(MINI_IPIP_NORM_2011.domains).sort(),
      miniIpip20.domains.map((domain) => domain.id).sort(),
    );
  });

  it('has domain means that are the average of their four facet means', () => {
    // The paper scores a domain that way, so a mistyped mean shows here. Both
    // sides are rounded to two places: 0.005 for each.
    for (const domain of ipipHexaco240.domains) {
      const facets = ipipHexaco240.facets.filter((facet) => facet.domain === domain.id);
      const average = facets.reduce((sum, facet) => sum + IPIP_HEXACO_NORM_2007.facets[facet.id].mean, 0) / 4;
      const printed = IPIP_HEXACO_NORM_2007.domains[domain.id].mean;
      assert.ok(Math.abs(average - printed) <= 0.01, `${domain.name}: ${average} against ${printed}`);
    }
  });

  it('prints the Patience facet and the 15 domain correlations of the paper', () => {
    const { mean, sd } = IPIP_HEXACO_NORM_2007.facets.patience;
    assert.deepEqual([mean, sd], [3.53, 0.77]);
    const code = Object.fromEntries(ipipHexaco240.domains.map((domain) => [domain.id, domain.code]));
    assert.deepEqual(
      Object.fromEntries(IPIP_HEXACO_NORM_2007.correlations.map(({ a, b, r }) => [`${code[a]}${code[b]}`, r])),
      // Ashton, Lee and Goldberg (2007), Table 3, signs read from the printed page.
      {
        HE: 0.1,
        HX: -0.24,
        HA: 0.41,
        HC: 0.17,
        HO: -0.19,
        EX: -0.13,
        EA: -0.24,
        EC: -0.1,
        EO: -0.18,
        XA: 0.14,
        XC: 0.18,
        XO: 0.34,
        AC: 0.05,
        AO: 0.04,
        CO: 0,
      },
    );
    assert.equal(IPIP_HEXACO_NORM_2007.correlations.length, 15);
  });

  it('is on the answer scale of the inventory it describes', () => {
    for (const [norm, inventory] of [
      [IPIP_HEXACO_NORM_2007, ipipHexaco240],
      [MINI_IPIP_NORM_2011, miniIpip20],
    ] as const) {
      assert.equal(norm.instrument, inventory.id);
      assert.deepEqual(norm.scale, { min: inventory.scale.min, max: inventory.scale.max });
    }
  });

  it('has a sex difference that follows from the means and spreads printed beside it', () => {
    const { women, men, d } = EMOTIONALITY_SEX_DIFFERENCE_2009;
    // (3.37 - 2.87) / sqrt((412 * 0.54^2 + 320 * 0.49^2) / 732) = 0.50 / 0.5187 = 0.964
    const pooled = Math.sqrt(
      ((women.n - 1) * women.sd ** 2 + (men.n - 1) * men.sd ** 2) / (women.n + men.n - 2),
    );
    assert.ok(Math.abs((women.mean - men.mean) / pooled - d) < 0.01);
  });

  it('gives every anchor a source', () => {
    assert.ok(FIDELITY_ANCHORS.length > 0);
    for (const anchor of FIDELITY_ANCHORS) {
      assert.ok(anchor.meaning && anchor.source.citation && anchor.source.url.startsWith('https://'), anchor.statistic);
    }
  });
});

describe('questionnaires', () => {
  it('asks the session items in their numbering', () => {
    assert.deepEqual(sessionQuestionnaireV1.before.map((item) => item.id), ['S0']);
    assert.deepEqual(
      sessionQuestionnaireV1.items.map((item) => item.id),
      'S1a S1b S1c S1d S2 S3 S4 S5 S6 S7 S8r S9r S10r S11 S12 S13 S14 S15 S16 S18'.split(' '),
    );
    assert.deepEqual(sessionQuestionnaireV1.repeat?.from, ['S2', 'S4', 'S6', 'S7']);
  });

  it('reverses the three items whose id ends in r, and no other', () => {
    const items = [...questionnaireItems(sessionQuestionnaireV1), ...questionnaireItems(endQuestionnaireV1)];
    assert.deepEqual(
      items.filter((item) => item.keyed === '-').map((item) => item.id),
      ['S8r', 'S9r', 'S10r'],
    );
  });

  it('asks how the person feels in the same words before and after', () => {
    const before = sessionQuestionnaireV1.before[0];
    const after = sessionQuestionnaireV1.items.find((item) => item.id === 'S15');
    assert.equal(after?.text, before.text);
    assert.deepEqual(after?.scale, before.scale);
    assert.deepEqual(
      sessionQuestionnaireV1.changes.map((change) => [change.before, change.after]),
      [['S0', 'S15']],
    );
  });

  it('asks the end items the source scales have, less two PETS items', () => {
    assert.deepEqual(
      endQuestionnaireV1.items.map((item) => item.id),
      [
        'E1-3 E1-4 E1-5 E1-6 E1-7 E1-8 E1-9',
        'E4-U1 E4-U2 E4-U3 E4-U4 E4-E1 E4-E2 E4-E4 E4-E5',
        'E5-SP1 E5-SP2 E5-SP3 E5-SP4 E5-SP5',
        'E6-CI1 E6-CI2 E6-CI3 E6-SAT1 E6-SAT2 E6-SAT3 E6-SAT4',
        'E7 E8 E9',
      ].flatMap((row) => row.split(' ')),
    );
  });

  it('builds each scale from items that exist, on one answer range, keyed alike', () => {
    const sizes: Record<string, number> = {};
    for (const questionnaire of [sessionQuestionnaireV1, endQuestionnaireV1]) {
      const items = new Map(questionnaireItems(questionnaire).map((item) => [item.id, item]));
      for (const scale of questionnaire.scales) {
        sizes[scale.id] = scale.items.length;
        for (const { id, keyed } of scale.items) {
          const item = items.get(id);
          assert.ok(item && item.scale.kind === 'rating', `${scale.id} names ${id}`);
          assert.deepEqual([item.scale.min, item.scale.max, item.keyed], [scale.min, scale.max, keyed], id);
        }
      }
    }
    assert.deepEqual(sizes, {
      S1: 4,
      E1: 7,
      'E4-understanding': 4,
      'E4-empathy': 4,
      E5: 5,
      'E6-continuance': 3,
      'E6-satisfaction': 4,
    });
  });
});

describe('observer form', () => {
  it('has four items a domain, two keyed each way', () => {
    assert.equal(traitObserverV1.items.length, 24);
    for (const domain of traitObserverV1.domains) {
      const items = traitObserverV1.items.filter((item) => item.domain === domain.id);
      assert.deepEqual(keyingOf(items), [2, 2], domain.name);
    }
  });

  it('takes each item from one item of the bank, with its domain, facet and keying', () => {
    const bank = new Map(ipipHexaco240.items.map((item) => [item.id, item]));
    assert.equal(new Set(traitObserverV1.items.map((item) => item.from)).size, 24);
    for (const item of traitObserverV1.items) {
      const original = bank.get(item.from ?? '');
      assert.ok(original, `${item.id} comes from ${item.from}`);
      assert.deepEqual(
        [item.domain, item.facet, item.keyed, item.source.wording],
        [original.domain, original.facet, original.keyed, original.text],
        item.id,
      );
    }
  });
});
