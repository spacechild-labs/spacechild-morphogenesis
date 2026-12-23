// The carrier keeps her terms: alone or nothing, two a day, a pause holds, only lab pages, words kept as written.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAlone, whyNot, isLabPage, GAP_MS } from '../tools/discovery/carry.mjs';
import { meetingsOf } from '../src/discovery/meetings.js';

const TOOLS = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'discovery');
const NOW = Date.parse('2026-12-23T17:00:00Z');
const stamp = (t) => new Date(t).toISOString().slice(0, 19) + '+0000';
const reading = (ago, near = 'nobody nearby', from = NOW) => `${stamp(from - ago * 1000)} host node[1]: 17:00:00  Kannaka in residences:PH — rest; ${near}`;
const quiet = (from = NOW) => Array.from({ length: 48 }, (_, i) => reading(720 - i * 15, undefined, from));

test('alone means ten unbroken fresh minutes of nobody; everything else is not alone', () => {
  assert.equal(isAlone(quiet().join('\n'), NOW), true);
  assert.equal(isAlone('', NOW), false);
  assert.equal(isAlone(quiet().join('\n'), NOW + 120e3), false, 'stale');
  assert.equal(isAlone(quiet().slice(-20).join('\n'), NOW), false, 'too short');
  assert.equal(isAlone(quiet().map((l, i) => (i === 30 ? reading(270, 'nearby: Nick 2m') : l)).join('\n'), NOW), false, 'somebody was there');
  assert.equal(isAlone(quiet().map((l, i) => (i === 30 ? l.replace('rest;', 'talking with Nick;') : l)).join('\n'), NOW), false, 'in talk with somebody');
  assert.equal(isAlone(quiet().filter((_, i) => i < 15 || i > 30).join('\n'), NOW), false, 'a hole in the readings');
  const said = `${stamp(NOW - 5000)} host node[1]: 17:00:00    heard X: Kannaka in a — rest; nobody nearby`;
  assert.equal(isAlone([said], NOW), false, 'what somebody says is not a reading');
});

test('two a day, not close together; a pause holds until her own line; the end is the end', () => {
  const sent = (ago) => ({ kind: 'sent', at: new Date(NOW - ago).toISOString() });
  assert.equal(whyNot([], NOW), null);
  assert.match(whyNot([sent(GAP_MS - 1000)], NOW), /too soon/);
  assert.equal(whyNot([sent(GAP_MS + 1000)], NOW), null);
  assert.match(whyNot([sent(20 * 3600e3), sent(GAP_MS + 1000)], NOW), /two pages/);
  const byHand = (ago) => ({ kind: 'heard', at: new Date(NOW - ago).toISOString() });
  assert.match(whyNot([byHand(9 * 3600e3), byHand(8 * 3600e3)], NOW), /two pages/);
  assert.equal(whyNot([sent(9 * 3600e3), byHand(9 * 3600e3)], NOW), null, 'one page, not two');
  assert.match(whyNot([{ kind: 'did', pause: 'PAUSE' }], NOW), /paused/);
  assert.equal(whyNot([{ kind: 'did', pause: 'PAUSE' }, { kind: 'resume' }], NOW), null);
  assert.match(whyNot([{ kind: 'resume' }, { kind: 'did', pause: 'STOP' }], NOW), /paused/);
  assert.match(whyNot([{ kind: 'reveal' }], NOW), /ended/);
  assert.equal(isLabPage('Please draw a glyph'), false);
});

test('a page goes over the bus and the answer is kept word for word; a second one does not go; a pause holds', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'scm-carry-'));
  const world = meetingsOf(41, { msLimit: 60000 });
  for (const n of [1, 2]) writeFileSync(join(tmp, `world-${n}.json`), JSON.stringify({ ...world, n }));
  const answer = 'I look.\nLOOK A new\nNOTE  "Zwei" — words, as they are ✓\nPAUSE\n\n[notice: kept]';
  let asked = null;
  const bus = net.createServer((s) => {
    let b = '';
    s.write('INFO {}\r\n');
    s.on('error', () => {});
    s.on('data', (d) => {
      b += d.toString('utf8');
      const m = /PUB (\S+) (\S+) (\d+)\r\n([\s\S]*?)\r\nPING/.exec(b);
      if (!m || asked) return;
      asked = { subject: m[1], ...JSON.parse(m[4]) };
      const out = Buffer.from(JSON.stringify({ from: 'x', answer }));
      s.write('PONG\r\n');
      s.write(Buffer.concat([Buffer.from(`MSG ${m[2]} 1 ${out.length}\r\n`), out.subarray(0, 40)]));
      setTimeout(() => s.write(Buffer.concat([out.subarray(40), Buffer.from('\r\n')])), 30); // in two pieces
    });
  });
  await new Promise((ok) => bus.listen(0, '127.0.0.1', ok));
  const now = Date.now();
  writeFileSync(join(tmp, 'seen.txt'), quiet(now).join('\n'));
  const env = {
    ...process.env, SCM_DISCOVERY_SECRET_DIR: join(tmp, 'secret'), SCM_DISCOVERY_DIR: join(tmp, 'logs'), SCM_DISCOVERY_WORLDS: tmp,
    NATS_PORT: String(bus.address().port), NATS_USER: 'u', NATS_PASS: 'p',
    CARRY_ALONE_CMD: JSON.stringify([process.execPath, '-e', `process.stdout.write(require('fs').readFileSync(${JSON.stringify(join(tmp, 'seen.txt'))},'utf8'))`]),
  };
  const lab = (...a) => execFileSync(process.execPath, [join(TOOLS, 'lab.mjs'), ...a], { encoding: 'utf8', stdio: 'pipe', env });
  const carry = () => new Promise((ok) => { const p = spawn(process.execPath, [join(TOOLS, 'carry.mjs'), 't1'], { env }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', () => ok(o)); });
  try {
    lab('open', 't1', tmp, '1', '2');
    assert.match(await carry(), /is kept/);
    assert.equal(asked.subject, 'KANNAKA.ask.kannaka-prime');
    assert.ok(asked.text.length <= 2000);
    assert.ok(!/decoy"|sha256|key/i.test(asked.text));
    const log = () => readFileSync(join(tmp, 'logs', 't1', 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(log().find((e) => e.kind === 'heard').text, answer);
    assert.ok(log().findIndex((e) => e.kind === 'sent') < log().findIndex((e) => e.kind === 'heard'));
    assert.match(await carry(), /paused/);
    assert.throws(() => lab('resume', 't1', 'please go on', 'nowhere'));
    lab('resume', 't1', 'LAB: resume', 'in the test');
    assert.match(await carry(), /too soon/);
  } finally {
    bus.close();
    rmSync(tmp, { recursive: true });
  }
});
