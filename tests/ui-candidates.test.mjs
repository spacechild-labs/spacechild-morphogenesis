// The Compose and Candidates panes, run from the ONE-FILE BUNDLE on the stand-in page (tests/ui-standin.mjs).
// Both act through the verbs of src/surface/verbs.js and nothing else. What this cannot show: layout, focus
// order, and what a real browser does. Development seeds only; a reserved seed is typed in to be refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { call } from '../src/surface/verbs.js';
import { memoryHost } from '../src/surface/hosts.js';
import { parseLog } from '../src/registry/log.js';
import { checkRecord } from '../src/registry/rules.js';
import { all, isHidden, startStudio } from './ui-standin.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const statusOf = (pane) => all(pane, (n) => n.getAttribute('role') === 'status').map((n) => n.textContent);

test('ui compose: the cost is shown before anything runs, and "Run it" runs exactly the estimated text', () => {
  const { byId, one } = startStudio();
  const pane = one('pane-compose');
  const text = byId('compose-text');
  const run = byId('compose-run');
  assert.equal(run.disabled, true, 'nothing runs before an estimate');
  assert.equal(one('compose-cost').hidden, true);
  assert.match(byId('compose-left').textContent, /^This session has made 0 of 32 runs and used 0 of 20000 ticks\./);
  run.fire('click');
  assert.match(statusOf(pane)[0], /Estimate it again first/);
  assert.equal(one('compose-outcome').hidden, true);

  byId('compose-estimate').fire('click');
  assert.match(statusOf(pane)[0], /^Valid\. Nothing has run yet\./);
  assert.equal(one('compose-cost').hidden, false);
  const cost = one('compose-cost').textContent;
  assert.match(cost, /Instances1.*Ticks2.*Steps \(instances times ticks\)2.*It would use1 run and 2 ticks of this session.*Left before it32 runs, 20000 ticks/);
  assert.equal(run.disabled, false);
  assert.match(byId('compose-left').textContent, /made 0 of 32 runs/, 'an estimate is not a run');

  // the text changes after the estimate: the run is off again
  text.value = text.value + ' ';
  text.fire('input');
  assert.equal(run.disabled, true);
  run.fire('click');
  assert.equal(one('compose-outcome').hidden, true);

  byId('compose-example').fire('click');
  byId('compose-estimate').fire('click');
  run.fire('click');
  const out = one('compose-outcome');
  assert.equal(out.hidden, false);
  assert.match(out.textContent, /designed, not discovered: a composed system is a calibration; exploratory, not pre-registered\./);
  assert.match(out.textContent, /Statuscomplete.*System digestsha256:928221ab1846552a55ca0b299b4ba65f69aaf71b01d94dd45877cb2c9f360ddd/);
  assert.match(out.textContent, /Instance a: scm\.e0\.fano-fold, complete, 2 ticks, run r-[0-9a-f]{16}\. Final state: /);
  assert.match(byId('compose-left').textContent, /made 1 of 32 runs and used 2 of 20000 ticks/);
  assert.equal(run.disabled, true, 'a second run needs a second estimate');
  // the same answer as the verb gives outside the page
  const direct = call(memoryHost({ role: 'person' }), 'run_system', { text: 'input bit[7] 1101000\n  |> fold(L0, target=3)\n  |> fold(L5, target=7)\n  |> observe(state, witness)\n' });
  assert.ok(out.textContent.includes(direct.value.systemDigest));

  // refusals: a text that is no pipeline, an unknown operator, a reserved seed
  for (const [bad, code] of [['hello', 'E_EXPR'], ['input bit[7] 1101000 |> launch(now)', 'E_EXPR_OPERATOR'], ['input real[7] seed=bb000001 dt=0.01 ticks=4', 'E_SURFACE_SEED']]) {
    text.value = bad;
    byId('compose-estimate').fire('click');
    assert.match(statusOf(pane)[0], new RegExp('^Not valid, so nothing can run\\. ' + code + ': '), bad);
    assert.equal(run.disabled, true, bad);
    assert.equal(one('compose-cost').hidden, true);
  }
  assert.match(byId('compose-left').textContent, /made 1 of 32 runs/);
  byId('compose-new').fire('click');
  assert.match(byId('compose-left').textContent, /made 0 of 32 runs/);
});

test('ui candidates: a proposal comes out as text, says "seen in play, not tested", and every text is shown as text', () => {
  const page = startStudio();
  const { byId, one, made } = page;
  const pane = one('pane-candidates');
  assert.match(byId('cand-run').textContent, /^It points at the run on the plate: scm\.[a-z0-9.-]+, seed [0-9a-f]{8}, ticks 0 to \d+\.$/);
  assert.equal(one('cand-made').hidden, true);
  const say = () => statusOf(pane)[1];
  const fill = (name, label, handle) => { byId('cand-name').value = name; byId('cand-label').value = label; byId('cand-handle').value = handle; };
  const htmlBefore = made.html.length;

  // refused: no handle, a reserved handle, a reserved name, a label that holds a label string
  fill('steady-shape', 'a shape that stays', '');
  byId('cand-propose').fire('click');
  assert.match(say(), /^No proposal made\. E_CANDIDATE: /);
  fill('steady-shape', 'a shape that stays', 'sigil-keeper');
  byId('cand-propose').fire('click');
  assert.match(say(), /^No proposal made\. E_CANDIDATE_RESERVED: /);
  fill('new-sigil', 'a shape that stays', 'person-p1');
  byId('cand-propose').fire('click');
  assert.match(say(), /^No proposal made\. E_CANDIDATE_RESERVED: /);
  fill('steady-shape', 'the identity.mark returns', 'person-p1');
  byId('cand-propose').fire('click');
  assert.match(say(), /^No proposal made\. E_CANDIDATE_RESERVED: /);
  assert.equal(one('cand-made').hidden, true);
  assert.equal(all(pane, (n) => n.tag === 'li').length, 0);

  // made: with a label that would be markup if it were ever read as markup
  const hostile = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  fill('steady-shape', hostile, 'person-p1');
  byId('cand-to').value = '0';
  byId('cand-propose').fire('click');
  assert.match(say(), /^A proposal is in the box below, for you to copy: scm\.motif\.[a-z0-9.-]+\.steady-shape, status proposed, seen in play, not tested\./);
  assert.equal(one('cand-made').hidden, false);
  const record = JSON.parse(byId('cand-record').value);
  assert.deepEqual([record.status, record.standing, record.derivation, record.support, record.proposer], ['proposed', 'seen in play, not tested', 'unclassed', 0, { kind: 'person', handle: 'person-p1' }]);
  assert.match(record.label, /^<img src=x onerror=alert\(1\)><script>alert\(2\)<\/script> \[seen in the studio, seed [0-9a-f]{8}, ticks 0 to 0\]$/);
  checkRecord(record);
  const items = all(pane, (n) => n.tag === 'li');
  assert.equal(items.length, 1);
  assert.equal(all(items[0], (n) => n.tag === 'q')[0].textContent, record.label, 'the label is in the list as text');
  assert.match(items[0].textContent, /proposed \(no curator has acted\)\. seen in play, not tested; class unclassed; .*proposed by person person-p1; 0 counterexamples/);
  const madeTags = made.html.slice(htmlBefore);
  assert.deepEqual(madeTags.filter((t) => /^(img|script|iframe|object|embed|style|link)$/.test(t)), [], 'no element was made from the text of a proposal');
  assert.deepEqual(all(pane, (n) => /^(img|script)$/.test(n.tag)), []);
  // the same name again: an id is used once
  byId('cand-propose').fire('click');
  assert.match(say(), /^No proposal made\. E_CANDIDATE_ID: /);

  // reading a pasted log: a log made by the verb outside the page, then the same log with an edited line
  const host = memoryHost({ role: 'agent', handle: 'agent-t1' });
  for (const name of ['first-one', 'second-one']) call(host, 'propose_motif', { record: call(host, 'draft_proposal', { law: 'scm.play.kink', name, label: 'pasted <b>' + name + '</b>' }).value.record });
  const logText = host.registry.read();
  assert.equal(parseLog(logText).lines.length, 2);
  byId('cand-log').value = logText;
  byId('cand-read').fire('click');
  assert.match(statusOf(pane)[0], /^2 candidates in 2 lines of the log\. This pane never changes a status\.$/);
  assert.deepEqual(all(pane, (n) => n.tag === 'q').map((n) => n.textContent), ['pasted <b>first-one</b>', 'pasted <b>second-one</b>']);
  assert.deepEqual(all(pane, (n) => n.tag === 'b'), []);
  byId('cand-log').value = logText.replace('first-one</b>', 'first-two</b>');
  byId('cand-read').fire('click');
  assert.match(statusOf(pane)[0], /^The log could not be read\. E_REGISTRY_LOG: /);
  assert.equal(all(pane, (n) => n.tag === 'li').length, 0);
  // no button of the pane names a curator's act
  const buttons = all(pane, (n) => n.tag === 'button').map((n) => n.textContent);
  assert.deepEqual(buttons, ['Read the log', 'Make the proposal', 'Copy']);
});

test('ui candidates and compose: both are parts of the studio, hidden in play, and reach the kernel through the surface only', () => {
  const { byId, root } = startStudio();
  const jumps = all(root, (n) => n.tag === 'button' && (' ' + n.className + ' ').includes(' btn-jump ')).map((n) => n.textContent);
  assert.ok(jumps.includes('Compose') && jumps.includes('Candidates'));
  for (const id of ['sec-compose', 'sec-candidates']) assert.equal(isHidden(byId(id)), false, id);
  byId('mode-play').fire('click');
  for (const id of ['sec-compose', 'sec-candidates']) assert.equal(isHidden(byId(id)), true, id + ' is hidden in play');
  for (const rel of ['src/ui/compose.js', 'src/ui/candidates.js']) {
    const text = read(rel);
    const imports = [...text.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['./dom.js', '../surface/verbs.js', '../surface/hosts.js'], rel);
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|\beval\(|new Function\(/, rel);
    assert.doesNotMatch(code, /'(validate|accept|reject|retire|promote|sign|freeze|spend)'/, rel + ' names no act of a curator or of the gate as a verb');
    assert.deepEqual([...new Set(code.split('\n').filter((l) => /\bcall\(/.test(l)).flatMap((l) => [...l.matchAll(/'([a-z]+_[a-z_]+)'/g)].map((m) => m[1])))].sort(),
      rel.endsWith('compose.js') ? ['estimate_system', 'get_evidence', 'run_system'] : ['draft_proposal', 'list_candidates', 'propose_motif'], rel);
  }
});
