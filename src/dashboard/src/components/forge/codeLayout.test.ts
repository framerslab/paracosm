/** Code a model wrote on one line, laid out to read: the shape it takes, and that no word of it changes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { codeLines } from './codeLayout';

/** Tools as models wrote them in runs of the hosted demo. */
const SUITABILITY = 'function execute(input){try{const w=Number.isFinite(+input.water_access_score)?Math.max(0,Math.min(100,+input.water_access_score)):0;const s=Number.isFinite(+input.terrain_slope_degrees)?Math.max(0,Math.min(60,+input.terrain_slope_degrees)):30;const r=Number.isFinite(+input.resource_diversity_score)?Math.max(0,Math.min(100,+input.resource_diversity_score)):0;const slopePenalty=Math.min(100,s*2.5);const score=Math.max(0,Math.min(100,Math.round(w*0.5+r*0.3+(100-slopePenalty)*0.2)));const tier=score>=70?\'favorable\':score>=45?\'cautious\':\'poor\';return{suitability_score:score,tier};}catch(e){return{suitability_score:0,tier:\'poor\'};}}';
const EXPOSURE = 'function execute(input){try{const c=Number.isFinite(+input.concentration_ug_per_l)?Math.max(0,Math.min(1000000,+input.concentration_ug_per_l)):0;const w=Number.isFinite(+input.water_intake_l_day)?Math.max(0,Math.min(100,+input.water_intake_l_day)):0;const b=Number.isFinite(+input.body_mass_kg)?Math.max(1,Math.min(500,+input.body_mass_kg)):1;const r=Number.isFinite(+input.removal_fraction)?Math.max(0,Math.min(1,+input.removal_fraction)):0;const exposure=c*w*(1-r)/b;const ratio=exposure* (1/0.7);return{estimated_exposure_ug_kg_day:Math.round(exposure*1000)/1000,reference_dose_ratio:Math.round(ratio*1000)/1000,screening_status:exposure>=0.7?\'at_or_above_reference\':\'below_reference\'};}catch(e){return{estimated_exposure_ug_kg_day:0,reference_dose_ratio:0,screening_status:\'below_reference\'};}}';

const bare = (code: string) => code.replace(/\s+/g, '');

test('a tool written on one line reads a statement a line, each block indented', () => {
  const { lines, laidOut } = codeLines(SUITABILITY);
  assert.equal(laidOut, true);
  assert.deepEqual(lines.slice(0, 3), [
    'function execute(input) {',
    '  try {',
    '    const w = Number.isFinite(+input.water_access_score) ? Math.max(0, Math.min(100, +input.water_access_score)) : 0;',
  ]);
  assert.deepEqual(lines.slice(-6), [
    "    const tier = score >= 70 ? 'favorable' : score >= 45 ? 'cautious' : 'poor';",
    '    return {suitability_score: score, tier};',
    '  } catch (e) {',
    "    return {suitability_score: 0, tier: 'poor'};",
    '  }',
    '}',
  ]);
});

test('an object too long for its line takes a line a field', () => {
  const { lines } = codeLines(EXPOSURE);
  const at = lines.indexOf('    return {');
  assert.equal(lines[at + 2], '      reference_dose_ratio: Math.round(ratio * 1000) / 1000,');
  assert.equal(lines[at + 4], '    };');
});

test('only the white space changes: strings, patterns, templates and comments stay as they were written', () => {
  const odd = "function execute(input){const re=/[{;]\\//g;const s=`a ${input.x?`b;{${input.y}`:'c; d'} e`;for(let i=0;i<3;i++){if(i%2){continue}else{s.replace(re,';')}}/* a; note */const o={a:1,b:[1,2,{c:3}],a_long_name_of_a_field:input.first_reading,another_long_name_of_a_field:input.second_reading};return o;}";
  for (const code of [SUITABILITY, EXPOSURE, odd]) {
    const { lines, laidOut } = codeLines(code);
    assert.equal(laidOut, true);
    assert.equal(bare(lines.join('\n')), bare(code));
  }
  const text = codeLines(odd).lines.join('\n');
  for (const kept of ['/[{;]\\//g', "`a ${input.x?`b;{${input.y}`:'c; d'} e`", 'for (let i = 0; i < 3; i++) {', '/* a; note */']) {
    assert.ok(text.includes(kept), `${kept} in\n${text}`);
  }
});

test('code on lines short enough to read, and code with no end, stay as they are', () => {
  const own = 'function execute(input) {\n  return { a: 1 };\n}\n';
  assert.deepEqual(codeLines(own), { lines: ['function execute(input) {', '  return { a: 1 };', '}'], laidOut: false });
  const cut = SUITABILITY.slice(0, 400);
  assert.deepEqual(codeLines(cut), { lines: [cut], laidOut: false });
  assert.deepEqual(codeLines(`${SUITABILITY}'`), { lines: [`${SUITABILITY}'`], laidOut: false });
});

test('a line break of the code stays where it is, since it can end a statement', () => {
  const note = `// ${'a long note of what the tool reads '.repeat(6)}`.trim();
  // This tool answers nothing: its return ends at the line break, and the view must not show it returning 0.
  const { lines, laidOut } = codeLines(`function execute(input){const a=1;return\n0; ${note}\n}`);
  assert.equal(laidOut, true);
  assert.deepEqual(lines, ['function execute(input) {', '  const a = 1;', '  return', '  0;', `  ${note}`, '}']);
  // An object the code broke over lines keeps them, however short it is.
  const broken = codeLines(`function execute(input){const o={a:1,\nb:2};${'const x=input.first_reading+input.second_reading;'.repeat(4)}return o;}`);
  assert.deepEqual(broken.lines.slice(1, 5), ['  const o = {', '    a: 1,', '    b: 2', '  };']);
});

test('a slash after a condition starts a pattern, one after a value divides, and one after a brace leaves the code as it is', () => {
  const rest = 'const x=input.first_reading+input.second_reading;'.repeat(4);
  const pattern = codeLines(`function execute(input){if(input.x) /a b;{/.test(input.x);let n=(input.a+1)/2;n=n++/3;${rest}return n;}`);
  assert.equal(pattern.laidOut, true);
  const text = pattern.lines.join('\n');
  for (const kept of ['if (input.x) /a b;{/.test(input.x);', 'let n = (input.a + 1) / 2;', 'n = n++ / 3;']) assert.ok(text.includes(kept), `${kept} in\n${text}`);
  const unsure = `function execute(input){if(input.x){} /a/.test(input.x);${rest}return 1;}`;
  assert.deepEqual(codeLines(unsure), { lines: [unsure], laidOut: false });
});

/** Statements that make a tool's one line long enough to be laid out. */
const REST = 'const reading=input.first_reading+input.second_reading;'.repeat(4);
const laid = (statements: string): string => {
  const { lines, laidOut } = codeLines(`function execute(input){${statements}${REST}return 1;}`);
  assert.equal(laidOut, true, statements);
  return lines.join('\n');
};

test('marks the code keeps apart stay apart where they would read as another, and a division that assigns is one mark', () => {
  const text = laid('let n=1 .toFixed();n= + +input.x- -input.y;n/=2;n=n++ +n;n=n+ ++input.z;const [first]=input.list;const caf\u00e9=~n;');
  for (const kept of ['let n = 1 .toFixed();', 'n = + +input.x - -input.y;', 'n /= 2;', 'n = n++ + n;', 'n = n + ++input.z;', 'const [first] = input.list;', 'const caf\u00e9 = ~n;']) {
    assert.ok(text.includes(kept), `${kept} in\n${text}`);
  }
  assert.ok(laid('const f=()=>{return + +input.x};').includes('return + +input.x'));
});

test('a brace in a template\u2019s own comment or pattern does not end it', () => {
  for (const template of ['`${/* } */ `a;b`}`', '`${input.x.replace(/}/g,"`")};c`', '`${input.x // }\n};d`']) {
    assert.ok(laid(`const s=${template};`).includes(`const s = ${template};`), template);
  }
});

test('code this reader loses its place in stays as it was written', () => {
  for (const code of ['const a=\\u0061;', `const s=${'`${'.repeat(40)}1${'}`'.repeat(40)};`]) {
    const whole = `function execute(input){${code}${REST}return 1;}`;
    assert.deepEqual(codeLines(whole), { lines: [whole], laidOut: false });
  }
});

test('objects in objects without end are not turned into more white space than code', () => {
  const deep = `function execute(input){return ${'{a:'.repeat(4000)}0${'}'.repeat(4000)};}`;
  const started = performance.now();
  assert.deepEqual(codeLines(deep), { lines: [deep], laidOut: false });
  assert.ok(performance.now() - started < 2_000);
});

test('code that starts on its second line, ends a note in spaces and breaks an empty block is laid out all the same', () => {
  const { lines, laidOut } = codeLines(`\nfunction execute(input){// reads both   \nif(input.x){\n}${REST}return 1;}`);
  assert.equal(laidOut, true);
  assert.deepEqual(lines.slice(0, 5), ['function execute(input) {', '  // reads both', '  if (input.x) {', '  }', '  const reading = input.first_reading + input.second_reading;']);
});

test('the longest code a run keeps is laid out at once', () => {
  const code = `function execute(input){return {${Array.from({ length: 6000 }, (_, i) => `field_${i}:input.f${i}`).join(',')}};}`;
  assert.ok(code.length > 120 * 1024);
  const started = performance.now();
  assert.equal(codeLines(code).lines.length, 6004);
  assert.ok(performance.now() - started < 2_000);
});
