// The discovery lab: the worlds are what they are said to be, a decoy cannot be told by counting or by asking
// twice, a guess comes before its answer, and what is written is kept word for word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { worldRule, step, pack, sortCells, WORLD_COUNT } from '../src/discovery/world.js';
import { meetingKey, meetingsOf } from '../src/discovery/meetings.js';
import { deal, testRule, clears, readCommands, readRule, BAR } from '../src/discovery/lab.js';
import { meet } from '../src/discovery/meet.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const mac = (t) => createHmac('sha256', 'test').update(t).digest('hex');
const world = meetingsOf(41, { msLimit: 60000 });

test('768 different worlds, each reversible, the same in all four directions, empty space stays empty', () => {
  const all = new Set();
  const q = (x) => ((x << 1) | (x >> 3)) & 15;
  for (let n = 0; n < WORLD_COUNT; n++) {
    const r = worldRule(n);
    all.add(r.join());
    assert.equal(new Set(r).size, 16);
    assert.equal(r[0], 0);
    for (let v = 0; v < 16; v++) assert.equal(r[q(v)], q(r[v]));
  }
  assert.equal(all.size, 768);
  assert.throws(() => worldRule(768), RangeError);
});

test('a run goes backward to where it began', () => {
  for (let n = 0; n < WORLD_COUNT; n += 31) {
    const r = worldRule(n);
    const inv = [];
    r.forEach((v, k) => { inv[v] = k; });
    const start = [pack(0, 0), pack(1, 0), pack(3, 2), pack(-1, -1)];
    let s = start;
    for (let t = 0; t < 24; t++) s = step(r, s, t);
    for (let t = 23; t >= 0; t--) s = step(inv, s, t);
    assert.deepEqual(sortCells(s), sortCells(start));
  }
});

test('a meeting is found again from its record, and keeps its name when turned or shifted', () => {
  assert.equal(world.cut, false);
  assert.ok(world.meetings.length >= 60);
  assert.equal(new Set(world.meetings.map((m) => m.key)).size, world.meetings.length);
  for (const m of world.meetings.slice(0, 20)) {
    const q = meet(worldRule(41), m.replay.rest, m.replay.mover, m.replay.lane, m.replay.beat);
    assert.equal(q.after.length, m.after);
  }
  const rest = [[0, 0], [1, 2]];
  const mover = [[-8, 0]];
  const turn = ([x, y]) => [1 - y, x];
  const a = meetingKey(rest, mover, [2, 0], 2);
  assert.equal(meetingKey(rest.map(turn), mover.map(turn), [0, 2], 2), a);
  assert.equal(meetingKey(rest.map(([x, y]) => [x + 6, y - 4]), mover.map(([x, y]) => [x + 6, y - 4]), [2, 0], 2), a);
});

test('half the worlds are decoys; a decoy keeps cell counts and gives the same answer every time', () => {
  const source = [1, 2, 3, 4].map((n) => ({ ...world, n }));
  const a = deal(source, mac);
  assert.equal(a.filter((w) => w.decoy).length, 2);
  assert.deepEqual(deal(source, mac), a);
  for (const w of a) {
    const ms = w.open.concat(w.sealed);
    assert.equal(ms.length, world.meetings.length);
    const bag = (f) => ms.map((m) => m.before + '>' + m.after + ' ' + f(m)).sort();
    assert.deepEqual(bag((m) => m.change), bag((m) => m.truth));
    const moved = ms.filter((m) => m.change !== m.truth).length;
    if (w.decoy) assert.ok(moved > ms.length / 4); else assert.equal(moved, 0);
  }
});

test('a rule is tested on sealed meetings only, and more tries make the bar stricter', () => {
  const w = deal([{ ...world, n: 1 }], mac)[0]; // one world: none is a decoy
  const p = w.sealed[0].path;
  const r = testRule(w, { path: p }, w.sealed[0].change, mac);
  assert.equal(r.n, w.sealed.filter((m) => m.path === p).length);
  assert.deepEqual(testRule(w, { path: p }, w.sealed[0].change, mac), r);
  assert.deepEqual(testRule(w, { path: 'no such path' }, 'same', mac), { n: 0, right: 0, chance: 1 });
  const good = { n: 10, right: 9, chance: 0.01 };
  assert.equal(clears(good, 1), true);
  assert.equal(clears(good, 6), false);
  assert.equal(clears({ n: BAR.minSealed - 1, right: 4, chance: 0.001 }, 1), false);
  assert.equal(clears({ n: 10, right: 7, chance: 0.001 }, 1), false);
});

test('commands are read only at the start of a line and in capitals; the rest is talk', () => {
  assert.deepEqual(readCommands('I might look at B.\nLOOK A\n**NOTE** it bends\n- GUESS A 3 => gone\nlook C'), [
    { verb: 'LOOK', rest: 'A' }, { verb: 'NOTE', rest: 'it bends' }, { verb: 'GUESS', rest: 'A 3 => gone' }]);
  assert.deepEqual(readRule('path=turn(0,1) + turn(1,0), rest=R2 => turned 1.'), { when: { path: 'turn(0,1) + turn(1,0)', rest: 'R2' }, change: 'turned 1' });
  assert.equal(readRule('it bends => maybe'), null);
});

test('a session: words kept as written, a guess before its answer, a broken log is seen, the reveal is complete', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'scm-lab-'));
  const name = 'selftest-' + process.pid;
  const dir = join(ROOT, 'experiments', 'discovery', name);
  const lab = (...a) => execFileSync(process.execPath, [join(ROOT, 'tools/discovery/lab.mjs'), ...a], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, SCM_DISCOVERY_SECRET_DIR: join(tmp, 'secret') } });
  try {
    for (const n of [1, 2]) writeFileSync(join(tmp, `world-${n}.json`), JSON.stringify({ ...world, n }));
    const opened = lab('open', name, tmp, '1', '2');
    assert.ok(!/decoy": ?true/.test(opened));
    assert.throws(() => lab('open', name, tmp, '1', '2'));
    assert.ok(lab('page', name).length <= 2000);
    const said = 'Some talk.\nNOTE  It bends, "I think"; twice.\nLOOK A new\nGUESS A 5 => same\nGUESS A 5 => gone\nRULE A path=held => gone\nLOOK B\nPROPOSE 1 bend | mine\nanything else';
    writeFileSync(join(tmp, 'a.txt'), said);
    lab('hear', name, join(tmp, 'a.txt'));
    const log = readFileSync(join(dir, 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(log.find((e) => e.kind === 'heard').text, said);
    assert.ok(!JSON.stringify(log).includes('"decoy":'));
    const did = log.filter((e) => e.kind === 'did');
    assert.equal(did[0].note, 'It bends, "I think"; twice.');
    assert.equal(did[2].guess.said, 'same');
    assert.match(did[3].result, /already shown/);
    assert.match(did[5].result, /page full/);
    const page = lab('page', name);
    assert.ok(page.length <= 2000);
    assert.ok(page.includes('It bends, "I think"; twice.'));
    const shown = JSON.parse(lab('reveal', name));
    assert.equal(shown.worlds.filter((w) => w.decoy).length, 1);
    assert.equal(shown.guesses.length, 1);
    assert.equal(shown.rules.length, 1);
    assert.throws(() => lab('page', name));
    assert.match(lab('verify', name), /holds together/);
    const text = readFileSync(join(dir, 'log.jsonl'), 'utf8');
    writeFileSync(join(dir, 'log.jsonl'), text.replace('It bends', 'It turns'));
    assert.throws(() => lab('verify', name));
  } finally {
    if (existsSync(dir)) rmSync(dir, { recursive: true });
    rmSync(tmp, { recursive: true });
  }
});
