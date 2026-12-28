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
  inventoryScale,
  itemProblems,
  scaleReliability,
  scoreInventory,
  scoreQuestionnaire,
  traitFidelityReport,
} from '../../../src/engine/conversation-twin/index.js';
import type {
  AssignedProfile,
  Inventory,
  InventoryResult,
  Item,
  ItemResponse,
  NormTable,
  Questionnaire,
  ScaleKey,
} from '../../../src/engine/conversation-twin/index.js';
import { midRanks, pearson, spearman } from '../../../src/engine/conversation-twin/statistics.js';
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

/** Fails unless two figures agree to nine decimals. */
function close(actual: number, expected: number, what: string): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: ${actual} against ${expected}`);
}

describe('scoreInventory', () => {
  it('reverses the minus-keyed items, averages ten items to a facet and four facets to a domain', () => {
    // Patience: plus-keyed 5 4 4 3 2, and minus-keyed 1 2 2 3 4, which turn to
    // 5 4 4 3 2. Sum 36, facet 3.6. Every other item is 3 either way, so the
    // domain is (3 + 3 + 3 + 3.6) / 4 = 3.15.
    const patience: Record<string, number> = {
      'A-Pati-01': 5, 'A-Pati-02': 4, 'A-Pati-03': 4, 'A-Pati-04': 3, 'A-Pati-05': 2,
      'A-Pati-06': 1, 'A-Pati-07': 2, 'A-Pati-08': 2, 'A-Pati-09': 3, 'A-Pati-10': 4,
    };
    const answers = ipipHexaco240.items.map(({ id }) => ({ id, value: patience[id] ?? 3 }));
    const result = scoreInventory(answers, ipipHexaco240, IPIP_HEXACO_NORM_2007);
    close(result.facets.patience.mean, 3.6, 'facet');
    close(result.facets.patience.z, 0.07 / 0.77, 'facet z, norm 3.53 (0.77)');
    close(result.facets.patience.percentile, 0.5362175866968946, 'facet percentile');
    close(result.domains.agreeableness.mean, 3.15, 'domain');
    close(result.domains.agreeableness.z, -0.39 / 0.51, 'domain z, norm 3.54 (0.51)');
    close(result.domains.agreeableness.percentile, 0.22222335131746207, 'domain percentile');
    close(result.domains.openness.mean, 3, 'a domain answered 3 throughout');
    assert.equal(result.norm, IPIP_HEXACO_NORM_2007.id);
    assert.deepEqual(result.answers, answers);
  });

  it('weighs facets alike, whatever their number of items', () => {
    // Three items at 5 and one minus-keyed item answered 5, which is 1: facets
    // 5 and 1, domain 3. The mean of the four items would be 4.
    const ids = ['A-Pati-01', 'A-Pati-02', 'A-Pati-03', 'A-Flex-03'];
    const small: Inventory = {
      ...ipipHexaco240,
      domains: ipipHexaco240.domains.filter((domain) => domain.id === 'agreeableness'),
      facets: ipipHexaco240.facets.filter((facet) => ['patience', 'flexibility'].includes(facet.id)),
      items: ipipHexaco240.items.filter((item) => ids.includes(item.id)),
    };
    const result = scoreInventory(ids.map((id) => ({ id, value: 5 })), small);
    assert.equal(result.domains.agreeableness.mean, 3);
    assert.deepEqual([result.domains.agreeableness.z, result.domains.agreeableness.percentile], [Number.NaN, Number.NaN]);
    assert.ok(!('norm' in result));
  });

  const four = miniIpip20.items.map(({ id }): ItemResponse => ({ id, value: 4 }));

  it('averages the items to a domain where there are no facets, on their own scale', () => {
    // 6, 2 turned to 6, 3 turned to 5, 5: mean 5.5 on a scale of 1 to 7.
    const given: Record<string, number> = { 'mini-01': 6, 'mini-07': 2, 'mini-19': 3, 'mini-23': 5 };
    const answers = four.map(({ id, value }) => ({ id, value: given[id] ?? value }));
    const { domains, facets } = scoreInventory(answers, miniIpip20, MINI_IPIP_NORM_2011);
    close(domains.extraversion.mean, 5.5, 'domain');
    close(domains.extraversion.z, (5.5 - 4.04) / 1.17, 'z');
    assert.deepEqual(facets, {});
  });

  it('refuses answers it cannot score in full, by item', () => {
    const score = (answers: ItemResponse[], norm?: NormTable) => () => scoreInventory(answers, miniIpip20, norm);
    const first = (value: number | string) => [{ id: 'mini-01', value }, ...four.slice(1)];
    assert.throws(score(four.slice(1)), /mini-01 has no answer/);
    assert.throws(score([...four, four[0]]), /mini-01 is answered twice/);
    assert.throws(score(first(8)), /mini-01 needs a whole number from 1 to 7, not 8/);
    assert.throws(score(first(3.5)), /not 3\.5/);
    assert.throws(score(first('4')), /not "4"/);
    assert.throws(score([...four, { id: 'mini-06', value: 4 }]), /mini-06 is not one of its items/);
    assert.throws(score(four, IPIP_HEXACO_NORM_2007), /is of ipip-hexaco-240, and the answers are to mini-ipip-20/);
  });
});

describe('scoreQuestionnaire', () => {
  const session: Record<string, number | string> = {
    S1a: 6, S1b: 5, S1c: 7, S1d: 6, S2: 5, S3: 4, S4: 5, S5: 3, S6: 6, S7: 5, S8r: 2, S9r: 7, S10r: 1,
    S11: 4, S12: 3, S13: 5, S14: 6, S15: 6, S16: 2, S18: 'It forgot my sister.',
  };
  const answers = Object.entries(session).map(([id, value]): ItemResponse => ({ id, value }));

  it('scores items, scale, change and the repeated item of a session', () => {
    const before: ItemResponse = { id: 'S0', value: 4 };
    const again: ItemResponse = { id: 'S17', value: 6, repeats: 'S4' };
    const { S18: words, ...rated } = session;
    assert.deepEqual(scoreQuestionnaire([before, ...answers, again], sessionQuestionnaireV1), {
      questionnaire: 'session-v1',
      // Reversed on 1 to 7: 8 - 2, 8 - 7, 8 - 1.
      items: { S0: 4, ...rated, S8r: 6, S9r: 1, S10r: 7 },
      // (6 + 5 + 7 + 6) / 4
      scales: { S1: { mean: 6 } },
      // S15 minus S0
      changes: { affectChange: 2 },
      repeat: { item: 'S4', first: 5, second: 6, discrepancy: 1 },
      text: { S18: words },
    });
  });

  it('leaves out the change and the repeat when they were not asked', () => {
    const result = scoreQuestionnaire(answers, sessionQuestionnaireV1);
    assert.deepEqual(result.changes, {});
    assert.ok(!('repeat' in result));
  });

  it('converts the BUS-11 mean to its published figure out of 100', () => {
    // 4 5 3 4 4 5 3: sum 28, mean 4, and 4 / 5 * 100 = 80.
    const bus = [4, 5, 3, 4, 4, 5, 3];
    const { scales } = scoreQuestionnaire(
      endQuestionnaireV1.items.map(({ id }, index) => ({ id, value: bus[index] ?? 6 })),
      endQuestionnaireV1,
    );
    assert.deepEqual(scales.E1, { mean: 4, percent: 80 });
    assert.deepEqual(scales.E5, { mean: 6 });
  });

  it('refuses a missing answer and a repeat that names no item it may repeat', () => {
    const withRepeat = (repeat: Partial<ItemResponse>) =>
      () => scoreQuestionnaire([...answers, { id: 'S17', value: 5, ...repeat }], sessionQuestionnaireV1);
    assert.throws(() => scoreQuestionnaire(answers.slice(1), sessionQuestionnaireV1), /S1a has no answer/);
    assert.throws(withRepeat({}), /S17 must say which item it repeats: S2, S4, S6, S7/);
    assert.throws(withRepeat({ repeats: 'S3' }), /S17 must say which item it repeats/);
    assert.throws(withRepeat({ repeats: 'S4', value: 8 }), /S17 needs a whole number from 1 to 7, not 8/);
  });
});

describe('correlations', () => {
  it('ranks tied values at the mean of the ranks they take up', () => {
    assert.deepEqual(midRanks([20, 10, 20, 40]), [2.5, 1, 2.5, 4]);
    // The same score, rounded two ways.
    assert.deepEqual(midRanks([0.1 + 0.2, 0.3, 0.5]), [1.5, 1.5, 3]);
  });

  it("gives Spearman's rho with ties", () => {
    // Ranks 1 2 3 4 against 1 2.5 2.5 4: 4.5 / sqrt(5 * 4.5) = sqrt(0.9). The
    // shortcut 1 - 6 * 0.5 / 60 would give 0.95.
    close(spearman([10, 20, 30, 40], [2, 3, 3, 5]), Math.sqrt(0.9), 'rho');
  });

  it('is NaN for two pairs, and for a side that never varies', () => {
    assert.ok(Number.isNaN(pearson([1, 2], [3, 5])));
    assert.ok(Number.isNaN(pearson([1, 2, 3], [3.1, 3.1, 3.1])));
    assert.equal(pearson([1, 2, 3], [2, 4, 6]), 1);
  });
});

describe('scaleReliability', () => {
  const key = (items: ScaleKey['items']): ScaleKey => ({ id: 'scale', name: 'Scale', min: 1, max: 7, items });
  const scale = key([{ id: 'a', keyed: '+' }, { id: 'b', keyed: '+' }, { id: 'c', keyed: '-' }]);
  // Eight people on one factor f with loadings 2, 1, 1 and unique parts of
  // variance 1: a = 4 + 2f + u, b = 4 + f + v, c = 4 + f + w, where f, u, v
  // and w are 1 or -1 and uncorrelated. c is minus-keyed, so it is answered 8 - c.
  const a = [7, 7, 5, 5, 3, 3, 1, 1];
  const b = [6, 4, 6, 4, 4, 2, 4, 2];
  const c = [2, 4, 4, 2, 4, 6, 6, 4];
  const people = a.map((_, i): ItemResponse[] => [{ id: 'a', value: a[i] }, { id: 'b', value: b[i] }, { id: 'c', value: c[i] }]);

  it('gives alpha and omega of a small scale, worked by hand', () => {
    // Variances 5, 2, 2 and covariances 2, 2, 1 (over n; n - 1 scales them all
    // alike): the sum has variance 9 + 2 * 5 = 19.
    // alpha = 3/2 * (1 - 9/19) = 15/19. omega = (2 + 1 + 1)^2 / (16 + 3) = 16/19.
    const { alpha, omega, n } = scaleReliability(people, scale);
    close(alpha, 15 / 19, 'alpha');
    close(omega, 16 / 19, 'omega');
    assert.equal(n, 8);
  });

  it('leaves out a person who did not answer every item', () => {
    const { alpha, n } = scaleReliability([...people, [{ id: 'a', value: 7 }, { id: 'b', value: 1 }]], scale);
    close(alpha, 15 / 19, 'alpha');
    assert.equal(n, 8);
  });

  it('gives alpha alone for two items', () => {
    // Variances 5 and 2, covariance 2: 2 * (1 - 7/11) = 8/11.
    const { alpha, omega } = scaleReliability(people, key(scale.items.slice(0, 2)));
    close(alpha, 8 / 11, 'alpha');
    assert.ok(Number.isNaN(omega));
  });

  it('is NaN for two people, and for people who all answer alike', () => {
    assert.deepEqual(scaleReliability(people.slice(0, 2), scale), { alpha: Number.NaN, omega: Number.NaN, n: 2 });
    assert.deepEqual(scaleReliability([people[0], people[0], people[0]], scale), { alpha: Number.NaN, omega: Number.NaN, n: 3 });
  });

  it('takes a domain or a facet of an inventory as a scale', () => {
    assert.equal(inventoryScale(ipipHexaco240, 'agreeableness').items.length, 40);
    const patience = inventoryScale(ipipHexaco240, 'patience');
    assert.equal(patience.items.length, 10);
    assert.deepEqual(patience.items[9], { id: 'A-Pati-10', keyed: '-' });
    assert.throws(() => inventoryScale(ipipHexaco240, 'neuroticism'), /no domain or facet neuroticism/);
  });
});

describe('traitFidelityReport', () => {
  // A norm on which a mean of 3 + z is z standard deviations out, and with two
  // correlations that are not 0.
  const even = { mean: 3, sd: 1 };
  const evenly = (table: Readonly<Record<string, unknown>>) => Object.fromEntries(Object.keys(table).map((id) => [id, even]));
  const pairs: Record<string, number> = { 'extraversion openness': 0.5, 'emotionality conscientiousness': -0.5 };
  const norm: NormTable = {
    ...IPIP_HEXACO_NORM_2007,
    id: 'even',
    domains: evenly(IPIP_HEXACO_NORM_2007.domains),
    facets: evenly(IPIP_HEXACO_NORM_2007.facets),
    correlations: IPIP_HEXACO_NORM_2007.correlations.map((pair) => ({ ...pair, r: pairs[`${pair.a} ${pair.b}`] ?? 0 })),
  };

  // Four twins. Their assigned z-scores follow three patterns that do not
  // correlate with each other: (-1 -1 1 1), (-1 1 -1 1) and (1 -1 -1 1).
  const one = 0.8413447460685429; // the share of a normal distribution below z = 1
  const percentiles = (z: readonly number[]) => z.map((value) => (value > 0 ? one : 1 - one));
  const [first, second, third] = [[-1, -1, 1, 1], [-1, 1, -1, 1], [1, -1, -1, 1]].map(percentiles);
  const assignedBy: Record<string, number[]> = {
    honestyHumility: first, emotionality: second, extraversion: third,
    agreeableness: first, conscientiousness: second, openness: third,
  };
  /** What each twin's items come to on 1 to 5, by domain: 3 plus the measured z. */
  const levels: Record<string, number[]> = {
    honestyHumility: [2, 2, 4, 4], // as assigned
    emotionality: [1, 5, 1, 5], // twice as far out
    extraversion: [5, 3, 3, 5], // as assigned, and 1 higher
    agreeableness: [2, 3, 3, 4], // half of it lost
    conscientiousness: [4, 2, 4, 2], // the other way round
    openness: [5, 3, 3, 5], // as assigned, and 1 higher
  };
  const assigned = [0, 1, 2, 3].map((twin): AssignedProfile => ({
    personality: Object.fromEntries(Object.entries(assignedBy).map(([id, values]) => [id, values[twin]])),
    facets: { patience: twin === 0 ? 1 - one : 0.5 },
  }));
  const administer = (table: Record<string, number[]>): InventoryResult[] => [0, 1, 2, 3].map((twin) => scoreInventory(
    ipipHexaco240.items.map((item) => {
      // The second twin agrees with all ten items of one facet, five keyed each
      // way. The facet comes to 3, which is that twin's level there.
      if (twin === 1 && item.facet === 'expressiveness') return { id: item.id, value: 5 };
      const level = table[item.domain][twin];
      return { id: item.id, value: item.keyed === '-' ? 6 - level : level };
    }),
    ipipHexaco240,
    norm,
  ));
  const pool = administer(levels);
  const report = traitFidelityReport(pool, assigned, norm);
  const half = Math.SQRT1_2;

  it('sets each measured trait beside the assigned one, in norm standard deviations', () => {
    const { honestyHumility, extraversion, conscientiousness, patience } = report.twins[0].traits;
    close(honestyHumility.assignedZ, -1, 'assigned z');
    assert.deepEqual([honestyHumility.zone, honestyHumility.measuredZ, honestyHumility.towardAssigned], ['low', -1, 1]);
    assert.deepEqual([extraversion.zone, extraversion.measuredZ, extraversion.towardAssigned], ['high', 2, 2]);
    // Assigned low and measured one standard deviation high.
    assert.deepEqual([conscientiousness.zone, conscientiousness.towardAssigned], ['low', -1]);
    // The Patience facet has the level of its domain, Agreeableness.
    assert.deepEqual([patience.zone, patience.towardAssigned], ['low', 1]);
    assert.deepEqual([report.twins[1].traits.patience.zone, report.twins[1].traits.patience.towardAssigned], ['mid', Number.NaN]);
  });

  it('gives each domain its rho, variance ratio, shift and reliability', () => {
    const expected: Record<string, [rho: number, ratio: number, shift: number]> = {
      honestyHumility: [1, 1, 0],
      emotionality: [1, 2, 0],
      extraversion: [1, 1, 1],
      // Ranks 1.5 1.5 3.5 3.5 against 1 2.5 2.5 4: 3 / sqrt(4 * 4.5). Squares 2 against 4.
      agreeableness: [half, half, 0],
      conscientiousness: [-1, 1, 0],
      openness: [1, 1, 1],
    };
    for (const [id, [rho, ratio, shift]] of Object.entries(expected)) {
      close(report.domains[id].spearmanRho, rho, `${id} rho`);
      close(report.domains[id].varianceRatio, ratio, `${id} variance ratio`);
      close(report.domains[id].shift, shift, `${id} shift`);
    }
    // Forty items that move as one.
    close(report.domains.honestyHumility.alpha, 1, 'alpha');
    close(report.domains.honestyHumility.omega, 1, 'omega');
    assert.ok(report.domains.extraversion.alpha < 1, 'the twin that agreed with everything lowers it');
  });

  it('gives the pool its discriminant gap, skew, both-poles share and structure', () => {
    // Own domain: 1 1 1 half -1 1. Other domains, by assigned domain: half;
    // half - 1; 1; 1; 1 + half; 1. That is 3 + half over 6, and 3 + 3 half over 30.
    close(report.pool.convergent, (3 + half) / 6, 'convergent');
    close(report.pool.discriminant, (3 + 3 * half) / 30, 'discriminant');
    close(report.pool.convergentMinusDiscriminant, (12 + 2 * half) / 30, 'gap');
    // Shifts 0 1 0 0 1 of the five domains that count.
    close(report.pool.desirabilitySkew, 0.4, 'desirability skew');
    // Plus times minus items over the facets: 514 pairs a twin. 25 of 4 * 514 are agreed with.
    close(report.pool.bothPolesAgreement, 25 / 2056, 'both poles');
    // Measured correlations: half (H-A), half (E-A), -1 (E-C), 1 (X-O), -half (A-C) and ten 0.
    // Against 0.5 (X-O) and -0.5 (E-C): 1 / sqrt((3.5 - 0.5 / 15) * 0.5) = sqrt(15 / 26).
    close(report.pool.structure, Math.sqrt(15 / 26), 'structure');
  });

  it('counts Emotionality in its own row and not as desirable', () => {
    const lower = traitFidelityReport(administer({ ...levels, emotionality: [1, 3, 1, 3] }), assigned, norm);
    close(lower.domains.emotionality.shift, -1, 'shift');
    close(lower.pool.desirabilitySkew, 0.4, 'desirability skew');
  });

  it('compares a second administration when there is one', () => {
    assert.ok(!('retest' in report.pool) && !('retest' in report.domains.openness));
    // One twin's Honesty-Humility goes from 2 to 3: 2 2 4 4 against 3 2 4 4 is
    // 3 / sqrt(4 * 2.75), and a shift of 1 over four twins. Its 40 items of the
    // pool's 960 move by 1, each a standard deviation of 1 / sqrt(2).
    const again = administer({ ...levels, honestyHumility: [3, 2, 4, 4] });
    const { domains, pool: whole } = traitFidelityReport(pool, assigned, norm, again);
    close(domains.honestyHumility.retest?.r ?? Number.NaN, 3 / Math.sqrt(11), 'r');
    close(domains.honestyHumility.retest?.meanAbsoluteShift ?? Number.NaN, 0.25, 'shift');
    close(domains.openness.retest?.r ?? Number.NaN, 1, 'r of a domain that stayed');
    close(whole.retest?.itemSd ?? Number.NaN, half / 24, 'item standard deviation');
  });

  it('tells what it could not compute from what came out as 0', () => {
    const three = Object.fromEntries(Object.keys(levels).map((id) => [id, [3, 3, 3, 3]]));
    const alike = traitFidelityReport(administer(three), assigned, norm);
    assert.equal(alike.domains.openness.varianceRatio, 0);
    assert.ok(Number.isNaN(alike.domains.openness.spearmanRho));
    assert.ok(Number.isNaN(alike.domains.openness.alpha));
    assert.ok(Number.isNaN(alike.pool.convergentMinusDiscriminant));
    assert.ok(Number.isNaN(alike.pool.structure));
    assert.equal(JSON.parse(JSON.stringify(alike)).pool.structure, null);
    const two = traitFidelityReport(pool.slice(0, 2), assigned.slice(0, 2), norm);
    assert.ok(Number.isNaN(two.domains.honestyHumility.spearmanRho));
  });

  it('prints the published figures and refuses lists that do not match', () => {
    assert.equal(report.anchors, FIDELITY_ANCHORS);
    assert.equal(report.n, 4);
    assert.throws(() => traitFidelityReport(pool, assigned.slice(1), norm), /3 assigned profiles for 4 results/);
    assert.throws(() => traitFidelityReport(pool, assigned, norm, pool.slice(1)), /3 retest results for 4 results/);
    assert.throws(() => traitFidelityReport(pool, assigned, MINI_IPIP_NORM_2011), /is of mini-ipip-20/);
    const mini = scoreInventory(miniIpip20.items.map(({ id }) => ({ id, value: 4 })), miniIpip20);
    assert.throws(() => traitFidelityReport([mini], assigned.slice(0, 1), norm), /the pool holds answers to mini-ipip-20/);
  });
});
