// Protocol e1-e2-v0.3, section 14: the prerequisites that are files or comparisons, held by tests.
//
// Here:
//   - the eight control topologies as data (experiments/fixtures/e1-e2-v0.3-controls.json): made again by the
//     kernel and by the Python reference of the recipe, and held to the table of section 7 of the text;
//   - the second implementation of this version (tools/oracle/laws_ref_b.py, "reference B") held to the digests
//     that docs/SECTION-14.md records, and compared with the kernel on the ten cases of section 14;
//   - the loop that makes the runs at dt/2 and dt/4 in a pass (stepRun of tools/round2/run.mjs) compared with
//     reference B at dt, dt/2 and dt/4 on the first 200 ticks (E1) and 100 ticks (E2);
//   - the list of cases an agreement record must hold;
//   - the two Python references as run paths: which files name them, and that none of those hands one a seed
//     that is not a development seed;
//   - the SHA-256 of a pinned file is that of its text with LF line ends.
// Python is needed; a missing Python fails these tests. A comparison that was skipped has not been made.
//   - the rules written in before the registration commit: which seeds reference B refuses (the less strict of
//     two options), what a disagreement between the implementations is, that retired seeds stay retired, and
//     that the two fixed paragraphs of a report go together.
// Development seeds only (dd000001 to dd000005). Nothing here runs, steps or prepares a training seed or a
// held-out seed of any protocol, and no spent or retired seed: the seed-refusal function of reference B is
// called with such names, and that function computes nothing. Reserved seed names are built from their parts
// so that this file holds none as text.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestFileText } from '../src/kernel/digest.js';
import { PROTOCOL, LAWS, CONTROL_SEEDS, CONTROLS_FILE, AGREEMENT_FILE, unitSpecs, manifestOf } from '../tools/round2/plan.mjs';
import { validate } from '../tools/round2/laws.mjs';
import { AGREEMENT_CASES, AGREEMENT_STEP_UNITS, AGREEMENT_STEPCHECK_UNITS, AGREEMENT_SCHEMA, STEPS, PINNED, controlsOf, agreementProblem, records, readFixtures } from '../tools/round2/run.mjs';
import { controlsByKernel, controlsByPython, controlFixture, checkCases, stepsCase, caseIds, rankGf2, pairCoverage, BOUNDS, NOT_COVERED, main as section14 } from '../tools/round2/section14.mjs';
import { DEV_SEEDS, kernelRun, readFixtureCases } from '../tools/oracle/laws_agree.mjs';
import { compareWithFixture } from '../tools/oracle/laws_agree_b.mjs';
import { LIMIT, NOMINAL } from '../tools/round2/analyze.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const TEXT = read(PROTOCOL.file);
const ACCOUNT = read('docs/SECTION-14.md');
const PYTHON = 'python';

function py(code, args) {
  const r = spawnSync(PYTHON, ['-B', '-c', code].concat(args || []), { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  assert.equal(r.error, undefined, 'Python is needed for this test and could not be started');
  return { code: r.status, out: String(r.stdout).trim(), err: String(r.stderr).trim() };
}

// ====================================================================================== the controls

test('the eight control topologies as data: the fixture is what the kernel and the Python reference of the recipe give', () => {
  assert.ok(existsSync(join(ROOT, CONTROLS_FILE)), CONTROLS_FILE + ' exists');
  const fixture = JSON.parse(read(CONTROLS_FILE));
  assert.deepEqual(Object.keys(fixture), ['schema', 'protocol', 'note', 'controls']);
  assert.deepEqual(fixture.controls.map((c) => c.seed), [...CONTROL_SEEDS], 'the eight controls of the plan, in order');
  const kernel = controlsByKernel();
  const python = controlsByPython(PYTHON);
  assert.deepEqual(fixture.controls, kernel, 'made again by the kernel, through the door');
  for (let k = 0; k < 8; k++) {
    const c = fixture.controls[k];
    assert.deepEqual(Object.keys(c), ['seed', 'triples', 'tries', 'rank', 'pairCoverage', 'tripleDigest', 'topologyDigest']);
    for (const field of ['seed', 'triples', 'tries', 'rank', 'pairCoverage', 'tripleDigest']) assert.deepEqual(python[k][field], c[field], c.seed + ': the Python reference gives the same ' + field);
    // what every control keeps and breaks (section 7)
    assert.equal(c.triples.length, 7);
    assert.equal(new Set(c.triples.map((t) => t.join(''))).size, 7, 'seven different triples');
    for (let p = 1; p <= 7; p++) assert.equal(c.triples.filter((t) => t.includes(p)).length, 3, 'three triples through every point');
    assert.notDeepEqual(c.pairCoverage, [0, 21, 0, 0], 'every pair on exactly one triple is broken');
    assert.equal(c.rank, rankGf2(c.triples));
    assert.deepEqual(c.pairCoverage, pairCoverage(c.triples));
    assert.ok(c.tries >= 1 && c.tries <= 66, 'docs/FOLD.md: the most tries needed among the first 400 seeds was 66');
  }
  // the form the runner asks for, and the file as the tool writes it
  const byRunner = controlsOf(fixture);
  assert.ok(byRunner instanceof Map && byRunner.size === 8);
  assert.equal(readFixtures('dev').controls.size, 8, 'a development pass now checks every control the door builds against the fixture');
  assert.deepEqual(controlFixture(PYTHON), fixture);
  assert.equal(read(CONTROLS_FILE), JSON.stringify(fixture, null, 1) + '\n');
});

test('the control fixture holds each control to the rank and the pair coverage of the table in section 7 of the text', () => {
  const fixture = JSON.parse(read(CONTROLS_FILE));
  const census = JSON.parse(read('experiments/fixtures/controls-census.json'));
  const rows = [...TEXT.matchAll(/^\| (cc[0-9a-f]{6}) \| 3,3,3,3,3,3,3 \| (\d+) \/ (\d+) \/ (\d+) \/ (\d+) \| (\d) \| (\d) \|$/gm)];
  assert.deepEqual(rows.map((m) => m[1]), [...CONTROL_SEEDS], 'the table has one row for each control, in order');
  rows.forEach((m, k) => {
    const c = fixture.controls[k];
    assert.deepEqual(c.pairCoverage, [Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])], c.seed + ': pair coverage');
    assert.equal(c.rank, Number(m[6]), c.seed + ': rank over GF(2)');
    const cls = census.recipe.classOfSeed[parseInt(c.seed.slice(2), 16) - 1];
    assert.equal(cls, Number(m[7]), c.seed + ': class in the census fixture');
    assert.equal(census.classes[cls].rank, c.rank);
    assert.deepEqual(census.classes[cls].pairCoverage, c.pairCoverage);
  });
  // the sentences of section 7 that name single controls
  assert.equal(fixture.controls[1].pairCoverage[3], 1, 'cc00000a has a pair of points on three triples');
  assert.deepEqual(fixture.controls.filter((c) => c.rank === 7).map((c) => c.seed), ['cc00000b', 'cc00000e'], 'two controls of rank 7');
  assert.deepEqual([...new Set(fixture.controls.map((c) => c.rank))].sort(), [5, 6, 7]);
  // a control seed is on the seed list of no registered protocol as a run seed (the door does not refuse it; it is never a run seed)
  const lists = JSON.parse(read('crates/fixtures/reserved-seeds.json'));
  for (const s of CONTROL_SEEDS) for (const law of Object.keys(lists.refusals || {})) assert.equal((lists.refusals[law] || {})[s] || null, null, s + ' is refused for no law');
});

// ====================================================================================== reference B

const TABLE = Object.fromEntries([...ACCOUNT.matchAll(/^\| `([^`]+)` \| [^|]* \| `([0-9a-f]{64})` \|$/gm)].map((m) => [m[1], m[2]]));

test('reference B and its tests are the files whose digests docs/SECTION-14.md records, and the specification is unchanged', () => {
  assert.deepEqual(Object.keys(TABLE).sort(), ['docs/LAWS.md', 'tools/oracle/laws_ref_b.py', 'tools/oracle/test_laws_ref_b.py']);
  for (const f of Object.keys(TABLE)) assert.equal(digestFileText(read(f)), 'sha256:' + TABLE[f], f + ' is not the file the account records; a change of it is noted there, with what was run again');
  const manifest = JSON.parse(read('experiments/fixtures/laws-MANIFEST.json'));
  assert.ok(JSON.stringify(manifest).includes(TABLE['docs/LAWS.md']), 'the specification has the digest the laws manifest pins');
  assert.ok(TEXT.includes('c0e19faf483963deeb1e11048cf933ab80d5abda'), 'the text names the commit of the specification');
});

test('section 14, the check: reference B agrees with the kernel on the ten cases (dd000001 to dd000005, first 200 ticks)', () => {
  const cases = checkCases(PYTHON);
  assert.deepEqual(cases.map((c) => c.id), AGREEMENT_CASES.slice(0, 10));
  for (const c of cases) {
    assert.equal(c.skipped, false);
    assert.equal(c.bound, c.id.startsWith('check-e1-') ? 1e-9 : 1e-7, c.id);
    assert.ok(c.passed && c.largest <= c.bound, c.id + ': largest difference ' + c.largest);
    assert.equal(c.values, 201 * 7);
  }
  assert.ok(TEXT.includes('largest difference over sites and ticks at most 1e-9 for E1 and at most 1e-7 for E2'));
  assert.deepEqual(BOUNDS, { [LAWS.e1]: 1e-9, [LAWS.e2]: 1e-7 });
});

test('reading 20, second half: the runner\'s loop at dt, dt/2 and dt/4 agrees with reference B on the first 200 ticks (E1) and 100 ticks (E2)', () => {
  const plan = unitSpecs('dev');
  assert.equal(AGREEMENT_STEP_UNITS.length, 10);
  for (const id of AGREEMENT_STEP_UNITS) {
    const spec = plan.find((u) => u.id === id);
    assert.ok(spec, id + ' is a unit of the development plan');
    assert.ok(!spec.condition.startsWith('shuffled-'), 'reference B cannot draw a control of this version: no such unit is compared with it');
    for (const step of STEPS) {
      const c = stepsCase(PYTHON, id, step);
      assert.equal(c.id, 'steps-' + id + '@' + step.name);
      assert.equal(c.values, ((spec.law === LAWS.e1 ? 200 : 100) + 1) * 7, c.id + ': every observed tick and site was compared');
      assert.ok(c.passed && c.largest <= BOUNDS[spec.law], c.id + ': largest difference ' + c.largest);
      assert.equal(c.skipped, false);
    }
  }
  // the units cover both laws, the seven lines with each offset, pairwise-only and uncoupled models; the text says what they do not cover
  const conditions = AGREEMENT_STEP_UNITS.map((id) => plan.find((u) => u.id === id)).map((u) => u.part + ' ' + u.condition + ' ' + (u.delta || ''));
  for (const want of ['e1a fano ', 'e1a pairwise-only ', 'e1a uncoupled ', 'e2 fano dplus', 'e2 fano dminus', 'e2 fano d0', 'e2 pairwise-only d0', 'e2 uncoupled d0']) assert.ok(conditions.includes(want), want);
  assert.ok(NOT_COVERED[0].includes('shuffled control of this version'));
});

test('the agreement record: its required cases are the cases the tool makes, and the runner refuses a record that lacks one', () => {
  assert.deepEqual(caseIds(), [...AGREEMENT_CASES]);
  assert.equal(AGREEMENT_CASES.length, 10 + 10 * 3 + 8);
  const plan = unitSpecs('dev');
  const reduced = unitSpecs('dev', { reduced: true });
  for (const id of AGREEMENT_STEPCHECK_UNITS) {
    assert.ok(plan.some((u) => u.id === id), id);
    assert.ok(reduced.some((u) => u.id === id), id + ' is one of the eight units tests/round2-harden.test.mjs compares with stepcheck.js');
  }
  assert.equal(AGREEMENT_STEPCHECK_UNITS.filter((id) => /shuffled-cc0000(0[9a-f]|10)-/.test(id)).length, 4, 'four of them have a control of this version in the model');
  const seedsUsed = new Set(AGREEMENT_CASES.map((id) => /dd00000\d/.exec(id)[0]));
  assert.deepEqual([...seedsUsed].sort(), [...DEV_SEEDS]);
  for (const id of AGREEMENT_CASES.slice(10)) assert.match(id, /dd00000[123]/, 'outside the ten cases of the check: dd000001 to dd000003 only (P-g)');
  const good = { schema: AGREEMENT_SCHEMA, protocolDigest: PROTOCOL.digest, cases: AGREEMENT_CASES.map((id) => (id.startsWith('stepcheck-') ? { id, passed: true, skipped: false, half: 1e-7, quarter: 1e-8, checkHalf: 1e-7, checkQuarter: 1e-8 } : { id, passed: true, skipped: false, sameBits: 1407, values: 1407 })) };
  assert.equal(agreementProblem(good), null);
  for (let k = 0; k < AGREEMENT_CASES.length; k++) {
    assert.equal(typeof agreementProblem(Object.assign({}, good, { cases: good.cases.filter((c, n) => n !== k) })), 'string', 'without ' + AGREEMENT_CASES[k]);
  }
  // the record itself is made after the freeze, with the digest of the frozen text; until then a pass is refused without it
  if (existsSync(join(ROOT, AGREEMENT_FILE))) assert.equal(agreementProblem(JSON.parse(read(AGREEMENT_FILE))), null, 'a committed record is the record of this digest');
  else assert.throws(() => readFixtures('train'), /no-agreement-record/);
  assert.equal(section14([]), 3, 'the tool does nothing without a file and a mode');
});

// ====================================================================================== the references as run paths

const REFERENCE_NAMERS = [
  'tests/laws-oracle.test.mjs', 'tests/round2-section14.test.mjs',
  'tools/oracle/laws_agree.mjs', 'tools/oracle/laws_agree_b.mjs', 'tools/oracle/laws_ref.py', 'tools/oracle/laws_ref_b.py',
  'tools/oracle/test_laws_ref.py', 'tools/oracle/test_laws_ref_b.py', 'tools/round2/section14.mjs',
];

test('the Python references are run paths that read no grant: the files that name them are a written list, and none hands one a seed outside the development family', () => {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const rel = dir + '/' + name;
      if (statSync(join(ROOT, rel)).isDirectory()) { if (name !== 'node_modules' && name !== '__pycache__' && name !== 'golden') walk(rel); continue; }
      if (/laws_ref/.test(readFileSync(join(ROOT, rel), 'utf8'))) found.push(rel);
    }
  };
  ['tools', 'scripts', 'tests'].forEach(walk);
  assert.deepEqual(found.sort(), REFERENCE_NAMERS, 'a new file that names a Python reference of the laws is entered here, after a look at the seeds it uses');
  // the two unit-test files of the references call their refusals with reserved seeds, to show the refusal; every other namer holds development and control seeds only
  const seedLike = /\b[0-9a-f]{2}0000[0-9a-f]{2}\b/g;
  for (const f of REFERENCE_NAMERS.filter((x) => !/test_laws_ref(_b)?\.py$/.test(x) && !/laws_ref(_b)?\.py$/.test(x))) {
    const other = (read(f).match(seedLike) || []).filter((s) => !/^dd0000/.test(s) && !/^cc0000/.test(s));
    assert.deepEqual(other, [], f + ' holds a seed that is not a development or control seed');
  }
  // the comparison tools refuse every seed but dd000001 to dd000005 before a reference or the kernel is asked
  assert.deepEqual([...DEV_SEEDS], ['dd000001', 'dd000002', 'dd000003', 'dd000004', 'dd000005']);
  for (const family of ['a' + '5', 'b' + '5', 'a' + '2', 'b' + 'b', 'a' + 'a', 'dd']) {
    const seed = family + (family === 'dd' ? '000006' : '000001');
    assert.throws(() => kernelRun({ lawId: LAWS.e1, lawVersion: '0.1.0', seed, dt: 0.01, maxTicks: 1, parameters: {} }), /is not a development seed/, family);
  }
  for (const c of readFixtureCases(join(ROOT, 'experiments', 'fixtures')).cases) assert.ok(DEV_SEEDS.includes(c.seed), 'the fixtures reference A wrote hold development seeds only');
  // the text says it: reference A knows no seed of this version (P-f), and reference B refuses them by family
  assert.ok(TEXT.includes('`tools/oracle/laws_ref.py`') && /knows no seed of this version/.test(TEXT));
});

test('reference B refuses the run seeds of this version and of every other protocol (the refusal only; nothing is computed)', () => {
  const code = [
    'import sys', 'sys.path.insert(0, sys.argv[1])', 'import laws_ref_b as r', 'out = []',
    'for s in sys.argv[2:]:',
    '    try:', '        r.refuse_seed(s)', '        out.append("let-through")',
    '    except r.Refused as e:', '        out.append(e.code)',
    'print(" ".join(out))',
  ].join('\n');
  const first = (family) => family + '000001';
  const last = (family) => family + '000014';
  const seeds = ['a' + '5', 'b' + '5'].flatMap((f) => [first(f), last(f)]).concat([first('a' + '2'), first('b' + 'b'), first('c' + '5'), 'cc000009', first('a' + '4'), first('c' + 'a')]);
  const r = py(code, [join('tools', 'oracle')].concat(seeds));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.split(' '), ['not-a-development-seed', 'not-a-development-seed', 'not-a-development-seed', 'not-a-development-seed', 'round-two-training-seed', 'held-out-seed',
    'not-a-development-seed', 'not-a-development-seed', 'not-a-development-seed', 'not-a-development-seed']);
  assert.equal(py(code, [join('tools', 'oracle'), 'dd000001']).out, 'let-through');
});

test('the stated rule of section 14: reference B refuses the seeds the specification names and every seed that is neither a development seed nor a spent round-one seed; it is not edited after its comparison', () => {
  const code = [
    'import sys', 'sys.path.insert(0, sys.argv[1])', 'import laws_ref_b as r', 'out = []',
    'for s in sys.argv[2:]:',
    '    try:', '        r.refuse_seed(s)', '        out.append("let-through")',
    '    except r.Refused as e:', '        out.append(e.code)',
    'print(" ".join(out))',
  ].join('\n');
  // the refusal function only: nothing is prepared, stepped or computed on any of these seeds
  const spent = 'a' + 'a';
  const asked = [
    [spent + '000001', 'let-through'], [spent + '000014', 'let-through'],                    // the spent round-one family, first and last: let through
    [spent + '000000', 'not-a-development-seed'], [spent + '000015', 'not-a-development-seed'],   // and nothing beside it
    ['b' + 'b' + '000001', 'held-out-seed'], ['b' + 'b' + '000014', 'held-out-seed'],            // named in docs/LAWS.md, section 14
    ['a' + '2' + '000001', 'round-two-training-seed'], ['a' + '2' + '000014', 'round-two-training-seed'],
    ['a' + '5' + '000001', 'not-a-development-seed'], ['a' + '5' + '000014', 'not-a-development-seed'],   // this version, by family
    ['b' + '5' + '000001', 'not-a-development-seed'], ['b' + '5' + '000014', 'not-a-development-seed'],
    ['c' + '5' + '000001', 'not-a-development-seed'], ['cc000009', 'not-a-development-seed'], ['cc000010', 'not-a-development-seed'],
    ['dd000000', 'not-a-development-seed'], ['dd000001', 'let-through'], ['dd000003', 'let-through'],
  ];
  const r = py(code, [join('tools', 'oracle')].concat(asked.map((a) => a[0])));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.split(' '), asked.map((a) => a[1]));
  // the text states this rule and no stricter one, says that it is the less strict of two options, and says why
  const s14 = TEXT.slice(TEXT.indexOf('## 14. '), TEXT.indexOf('## 15. '));
  assert.ok(s14.includes('every seed that is neither a development seed (`dd` and six hex digits, from `dd000001` on) nor a spent round-one seed'));
  assert.ok(s14.includes('This is the less strict of two options, said plainly.'));
  assert.ok(s14.includes('an edit after the comparison would cost more than it buys'));
  assert.ok(s14.includes('The round-one seeds are spent and public; round one was a dry run and is never evidence'));
  assert.ok(s14.includes('tells nothing about any reserved seed'));
  assert.ok(s14.includes('The second implementation is not edited after its comparison'));
  assert.ok(!/refuses every seed of section 7 that is not a development seed/.test(TEXT), 'the sentence that asked for more than the file does is gone');
  assert.ok(!/At the freeze this sentence is replaced/.test(TEXT), 'nothing of section 14 is left to be replaced at the freeze');
  // no file that names a reference holds a spent seed as text (the test of the run paths above), and the spent seeds are not used for trying tools
  assert.ok(TEXT.includes('The spent round-one seeds and the retired seeds of version 0.2 are not used for it.'));
  assert.ok(/does not start/.test(read('docs/V0.3-RULINGS.md')) && /Ruled by the lead: the text is changed, the file is not/.test(read('docs/V0.3-RULINGS.md')));
});

test('a disagreement is any bit: reference B gives the bits of every state value, drive value and energy in the fixtures the earlier reference wrote', () => {
  const fixtures = readFixtureCases(join(ROOT, 'experiments', 'fixtures')).cases;
  assert.equal(fixtures.length, 10, 'the ten cases of section 14, as the earlier reference wrote them');
  let values = 0;
  for (const f of fixtures) {
    const c = compareWithFixture(PYTHON, f);
    assert.deepEqual(c.notes, [], f.id);
    assert.ok(c.pass && c.values > 0 && c.same === c.values && c.uSame === c.uValues && c.eSame === c.eValues && c.metricsSame, f.id + ': ' + c.same + ' of ' + c.values + ' state values with the same bits');
    values += c.values;
  }
  assert.equal(values, 10 * 201 * 7);
  // with the ten check- cases of the record (reference B against the kernel, equal bits) this ties all three implementations on these ten cases
  const s14 = TEXT.slice(TEXT.indexOf('## 14. '), TEXT.indexOf('## 15. '));
  for (const words of [
    'any state value that differs in any bit between the two Python references, or between either of them and the kernel',
    'any agreement case that one implementation refuses and another runs',
    'The pass does not start.', 'A pass under way is void.', 'The disagreement is recorded with both digests.', 'Nothing is edited to make them agree.',
    'This text gets a new version',
  ]) assert.ok(s14.includes(words), words);
  assert.ok(TEXT.slice(TEXT.indexOf('- P3. ')).includes('a pass that is under way when a disagreement between the implementations is found'));
});

test('rules asked for by the reviewer of version 0.2: retired seeds stay retired for every later text, and the two fixed paragraphs of a report go together', () => {
  const s2 = TEXT.slice(TEXT.indexOf('### 2.2 '), TEXT.indexOf('## 3. '));
  const s7 = TEXT.slice(TEXT.indexOf('## 7. '), TEXT.indexOf('## 8. '));
  assert.ok(s2.includes('stay retired for every later version of this protocol, every amendment of it and every rerun of it. No later text may release them'));
  assert.ok(s7.includes('Once spent, never released.') && s7.includes('no later text may release it'));
  const s13 = TEXT.slice(TEXT.indexOf('## 13. '), TEXT.indexOf('## 14. '));
  const at2 = s13.indexOf('"' + LIMIT + '"');
  const at3 = s13.indexOf('"' + NOMINAL + '"');
  assert.ok(at2 > 0 && at3 > at2, 'the limit sentence is item 2 and the paragraph on nominal levels item 3');
  assert.equal(s13.slice(at2, at3).split('\n').length, 2, 'nothing stands between the two items');
  assert.ok(s13.includes('An excerpt without both is not a report of this protocol and is not cited as one.'));
  assert.ok(s13.includes('carries both, word for word, the sentence of item 2 first and the paragraph of item 3 directly after it'));
  assert.ok(LIMIT.includes('against these eight controls, not proof the seven lines are special'));
  assert.ok(NOMINAL.startsWith('The levels of the intervals in this report are nominal.'));
  // the files the analysis writes: every place in its source that prints the limit sentence as a paragraph of its own prints the other directly after it
  const source = read('tools/round2/analyze.mjs');
  const heads = [...source.matchAll(/, '', LIMIT, ''(, NOMINAL)?/g)];
  assert.ok(heads.length >= 2, 'the report and the void file');
  for (const m of heads) assert.equal(m[1], ', NOMINAL', 'LIMIT as a paragraph is followed by NOMINAL');
});

// ====================================================================================== reading 10

test('reading 10: the SHA-256 of a pinned file is that of its text with LF line ends, so a checkout that converts line ends gives the same digests', () => {
  assert.equal(digestFileText('a\r\nb\r\n'), digestFileText('a\nb\n'));
  assert.notEqual(digestFileText('a\nb\n'), digestFileText('a\nb'));
  const r = records('dev', { reduced: true });
  let checked = 0;
  for (const f of PINNED) {
    if (!existsSync(join(ROOT, f))) continue;
    const lf = read(f);
    const crlf = lf.replace(/\n/g, '\r\n');
    assert.notEqual(crlf, lf, f);
    assert.equal(r.pinned[f], digestFileText(crlf), f + ': the recorded digest is the digest of the CRLF form too');
    assert.equal(r.pinned[f], digestFileText(lf), f);
    checked += 1;
  }
  assert.ok(checked >= PINNED.length - 1, 'every pinned file that exists was checked (the agreement record is made after the freeze)');
  assert.equal(digestFileText(TEXT.replace(/\n/g, '\r\n')), PROTOCOL.digest, 'the protocol text has the digest of the registry entry under either line end');
  assert.ok(TEXT.includes('it is not the SHA-256 of the raw bytes on disk, so a checkout that converts line ends gives the same digests'));
});

// ====================================================================================== what the text says of all this

test('the text and the account say the same about the second implementation: what its writer read, which controls were compared, what is not covered', () => {
  const s14 = TEXT.slice(TEXT.indexOf('## 14. '), TEXT.indexOf('## 15. '));
  assert.ok(s14.includes('`tools/oracle/laws_ref_b.py`'), 'section 14 names the file of the second implementation');
  assert.ok(s14.includes('as its writer reports'), 'blindness is a report of the writer, and the text says so');
  assert.ok(/did not read this protocol text/.test(s14), 'the text no longer says the writer took the seeds from it');
  for (const doc of ['`docs/CONTRACTS.md`, section 12', '`docs/ROUND-TWO.md`', '`docs/ROUND-TWO-DECISIONS.md`']) assert.ok(s14.includes(doc), 'section 14 lists ' + doc + ' among what the writer read');
  assert.ok(/no control of this version/.test(s14) && /cc000001/.test(s14), 'the controls compared with the second implementation are those of version 0.2');
  assert.ok(/No control of version 0\.3 was compared/.test(ACCOUNT));
  assert.ok(ACCOUNT.includes('as its writer reports'));
  assert.ok(/python -B/.test(ACCOUNT) && /python -B/.test(read('docs/ROUND-TWO.md')), 'the commands start Python with -B, so no cache folder dirties the tree before a pass');
  assert.ok(!existsSync(join(ROOT, 'tools', 'oracle', '__pycache__')), 'no Python cache folder under tools/: the runner would refuse a pass with dirty-tree');
  // the door does not refuse a control seed or the bootstrap seed; the text says they are never run seeds
  const s7 = TEXT.slice(TEXT.indexOf('## 7. '), TEXT.indexOf('## 8. '));
  assert.ok(/no door refuses them/.test(s7) && /never (a seed|seeds) of a run/.test(s7));
  assert.throws(() => validate(manifestOf(Object.assign({}, unitSpecs('dev')[0], { seed: 'c' + '5' + '000001' }))), /seed-not-of-this-protocol/, 'the tools of this version build nothing on the bootstrap seed');
  assert.throws(() => validate(manifestOf(Object.assign({}, unitSpecs('dev')[0], { seed: 'cc000009' }))), /seed-not-of-this-protocol/, 'nor on a control seed as a run seed');
});
