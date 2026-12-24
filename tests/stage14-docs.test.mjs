// The documents of Stage 14 against the tree. Nothing here runs a law: the pair fixture is not built again
// (tests/e3-pairs.test.mjs does that and pins the digest of its rows); this file holds the written numbers to
// each other and to the constants of the code, and the wording to the rules of the stage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CANONICALIZER } from '../src/observe/equivalence.js';
import { PROBE_SET } from '../src/observe/continuation.js';
import { OBS_SCHEMA_E3 } from '../src/observe/stream-e3.js';
import { PORT_ANCHORED_PROJECTION } from '../src/observe/layout-ports.js';
import { PAIR_STANDING, PAIR_KINDS } from '../src/observe/pairs.js';
import { PROTOCOLS } from '../src/kernel/protocols/index.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const NEW_ADRS = [
  '0013-record-three-kinds-of-equivalence.md',
  '0014-give-kute-an-observation-contract.md',
  '0015-separate-the-visual-witness-from-the-artists-interpretation.md',
  '0016-promote-a-reusable-action-through-an-independent-task.md',
];
const STAGE_DOCS = ['README.md', 'docs/E3.md', 'docs/KUTE.md', 'docs/OVERLAY.md', 'docs/REPRODUCE.md', 'docs/STAGE-14.md', 'docs/STAGE-14-DECISION.md', 'docs/E5-DRAFT.md']
  .concat(NEW_ADRS.map((n) => 'docs/adr/' + n));

test('stage 14 docs: sixteen decision records, all Proposed; the four new ones name the directive as their source', () => {
  const files = readdirSync(join(ROOT, 'docs/adr')).filter((n) => /^\d{4}-.*\.md$/.test(n)).sort();
  assert.equal(files.length, 16);
  const index = read('docs/adr/README.md');
  assert.match(index, /^Sixteen records, all \*\*Proposed\*\*/m);
  for (const f of files) {
    assert.ok(index.includes('](' + f + ')'), 'the index lists ' + f);
    assert.match(read('docs/adr/' + f).split('\n')[2], /^Status: \*\*Proposed\*\* \(not yet accepted by the steward\)\. Source: /, f);
  }
  NEW_ADRS.forEach((f, k) => {
    const text = read('docs/adr/' + f);
    assert.ok(files.includes(f));
    assert.match(text.split('\n')[0], new RegExp('^# ADR-SCM-00' + (13 + k) + ': '));
    assert.match(text, /Stage 14, development directive", version 0\.2, section 4/);
    assert.match(text, /not the PRD/);
    assert.match(text, /^In this stage: /m);
  });
  assert.match(read('docs/adr/' + NEW_ADRS[0]), /not a blind implementation/);
  assert.match(read('docs/adr/' + NEW_ADRS[1]), /written and not run/);
  assert.match(read('docs/adr/' + NEW_ADRS[3]), /In this stage: text only\. Nothing is built\./);
});

test('stage 14 docs: E5 is a DRAFT under docs/, registered nowhere, and names no seed but those of the pair fixture', () => {
  const text = read('docs/E5-DRAFT.md');
  const lines = text.split('\n');
  assert.match(lines[0], /^# DRAFT/);
  assert.match(lines[2], /^\*\*DRAFT\. .*not registered, not frozen.*No seed family is reserved.*\*\*$/);
  // every run of 8 hex digits is a development seed of the pair fixture: pattern, run or relabel, index 0..39
  const hex = text.match(/(?<![0-9a-f])[0-9a-f]{8,}(?![0-9a-f])/g) || [];
  assert.ok(hex.length >= 6, 'the fixture seeds are named');
  for (const h of hex) {
    assert.match(h, /^dd00[123]0[0-9a-f]{2}$/, h + ' is not a seed of the pair fixture');
    assert.ok(parseInt(h.slice(6), 16) < 40, h);
  }
  assert.doesNotMatch(text, /0x[0-9a-fA-F]/);
  assert.equal((text.match(/\[BLANK: /g) || []).length >= 6, true, 'what is open is left as named blanks');
  // not a protocol of the repository
  assert.equal(existsSync(join(ROOT, 'experiments/protocols/e5-v0.1.md')), false);
  assert.equal(readdirSync(join(ROOT, 'experiments/protocols')).some((n) => /e5/i.test(n)), false);
  assert.equal(readdirSync(join(ROOT, 'src/kernel/protocols')).some((n) => /e5/i.test(n)), false);
  for (const p of PROTOCOLS) assert.doesNotMatch(String(p.id), /e5/i);
  // the two tables of the directive are whole: seven observations, six outcomes
  const table = (heading) => text.slice(text.indexOf(heading)).split('\n## ')[0].split('\n').filter((l) => l.startsWith('| ')).length - 1;
  assert.equal(table('## 5. The observation table'), 7);
  assert.equal(table('## 9. What to do with each outcome'), 6);
});

test('stage 14 docs: the one command is a command of the dispatcher, and the counts are written the same everywhere', () => {
  assert.ok(existsSync(join(ROOT, 'scripts/commands/pairs.mjs')));
  const readme = read('README.md');
  assert.match(readme, /^node scripts\/scm\.mjs pairs$/m);
  const rows = {
    reversal: [40, 40, 40, 40],
    identical: [0, 0, 40, 40],
    'other-schedule': [40, 40, 14, 5],
    'other-class': [40, 40, 0, 0],
  };
  assert.deepEqual(Object.keys(rows), [...PAIR_KINDS]);
  for (const f of ['README.md', 'docs/E3.md', 'docs/STAGE-14.md']) {
    const text = read(f);
    for (const kind of PAIR_KINDS) {
      const line = text.split('\n').find((l) => l.startsWith('| `' + kind + '`') && /\|\s*\d+\s*\|/.test(l));
      assert.ok(line, f + ' has a row of counts for ' + kind);
      const cells = line.split('|').map((c) => c.trim()).filter((c) => /^\d+$/.test(c)).map(Number).slice(0, 4);
      assert.deepEqual(cells, rows[kind], f + ', ' + kind);
    }
  }
  // the digest of the rows is the one tests/e3-pairs.test.mjs pins
  const pinned = read('tests/e3-pairs.test.mjs').match(/sha256:[0-9a-f]{64}/g) || [];
  const written = read('docs/STAGE-14.md').match(/Digest of the 160 rows: `(sha256:[0-9a-f]{64})`/);
  assert.ok(written && pinned.includes(written[1]), 'the rows digest of the audit sheet is the pinned one');
  assert.ok(read('docs/E3.md').includes(written[1]));
});

test('stage 14 docs: the version pins of the audit sheet are the constants of the code', () => {
  const sheet = read('docs/STAGE-14.md');
  assert.ok(sheet.includes('`' + CANONICALIZER.id + '` ' + CANONICALIZER.version));
  assert.equal(CANONICALIZER.maxOrderings, 40320);
  assert.ok(sheet.includes('`' + PROBE_SET.id + '` ' + PROBE_SET.version + ', horizon ' + PROBE_SET.horizon));
  assert.ok(sheet.includes('`' + OBS_SCHEMA_E3 + '`'));
  assert.ok(sheet.includes('`' + PORT_ANCHORED_PROJECTION + '`'));
  assert.equal(PROBE_SET.probes.length, 6);
  for (const p of PROBE_SET.probes) assert.ok(read('docs/E3.md').includes('`' + p.id + '`'), 'docs/E3.md names the probe ' + p.id);
});

test('stage 14 docs: the README leads from each claim to a commit that exists, a split and a file that exists', (t) => {
  const readme = read('README.md');
  const part = readme.slice(readme.indexOf('### Where each claim comes from'));
  const table = part.split('\n\n')[1].split('\n').filter((l) => l.startsWith('| ')).slice(1);
  assert.ok(table.length >= 5);
  assert.ok(readme.includes('](experiments/reports/e1-e2-v0.3/train/report.md)'), 'the training report is linked');
  const commits = [];
  for (const line of table) {
    for (const m of line.matchAll(/\]\(([^)]+)\)/g)) assert.ok(existsSync(join(ROOT, m[1])), m[1] + ' exists');
    for (const m of line.matchAll(/`([0-9a-f]{40})`/g)) commits.push(m[1]);
  }
  assert.equal(commits.length, 5, 'four of round two and the KUTE pass');
  const round = read('docs/ROUND-TWO.md');
  for (const c of commits.slice(0, 3)) assert.ok(round.includes(c), 'docs/ROUND-TWO.md names ' + c);
  let git = true;
  try { execFileSync('git', ['rev-parse', '--git-dir'], { cwd: ROOT, windowsHide: true, stdio: 'pipe' }); } catch (err) { git = false; }
  if (!git) { t.diagnostic('no git here: the five commit ids were not looked up'); } else {
    for (const c of commits) {
      const kind = execFileSync('git', ['cat-file', '-t', c], { cwd: ROOT, windowsHide: true }).toString().trim();
      assert.equal(kind, 'commit', c);
    }
  }
  // the three groups are apart, and the README says what the door does today
  for (const head of ['**Completed training.**', '**Unspent held-out data.**', '**Exploratory tooling.**']) assert.ok(part.includes(head), head);
  assert.match(part, /The door refuses those 20 seeds as spent \(`E_SEED_SPENT`\) for E1 and E2, for every caller/);
});

test('stage 14 docs: every table of stage numbers stands under the word development, and nothing is claimed', () => {
  for (const f of STAGE_DOCS) {
    const text = read(f);
    if (f !== 'docs/OVERLAY.md' && f.indexOf('0016') < 0) assert.match(text, /development/i, f);
    // a decoder, a viewer or KUTE is never said to add value: every sentence that speaks of adding value or
    // use denies it or leaves it open; and nothing is called emergent, a language or an instruction
    for (const sentence of text.split(/(?<=[.!?:])\s+/)) {
      if (!/\badd(s|ed|ing)? (value|nothing|utility)\b|\badds? no\b/i.test(sentence)) continue;
      assert.match(sentence, /\bnothing\b|\bwhether\b|\bnot\b|\bno\b/i, f + ': ' + sentence.slice(0, 160));
    }
    assert.doesNotMatch(text, /\bis emergent\b|\bemerged\b|\ba language of\b|\bcarries an instruction\b/i, f);
  }
  for (const f of ['README.md', 'docs/E3.md', 'docs/KUTE.md', 'docs/STAGE-14.md', 'docs/E5-DRAFT.md']) {
    assert.ok(read(f).toLowerCase().includes(PAIR_STANDING), f + ' says: ' + PAIR_STANDING);
  }
  const honest = /the measured path distinguishes some histories that the final unnumbered structure merges/i;
  for (const f of ['README.md', 'docs/STAGE-14.md', 'docs/E5-DRAFT.md']) assert.match(read(f), honest, f);
  // the audit sheet leaves the decision to a reviewer, and its next step is marked as a proposal
  const sheet = read('docs/STAGE-14.md');
  assert.match(sheet, /## Decision\n\n\*\*Written in `docs\/STAGE-14-DECISION\.md`\*\*, from the reports of two independent reviewers/);
  assert.match(sheet, /### Proposal of the builders, withdrawn after review/);
  // no learned grouping is described as existing
  assert.match(read('docs/KUTE.md'), /This stage writes `learned: false` only/);
});
