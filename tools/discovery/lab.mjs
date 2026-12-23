// One session of the lab. Everything said and done is a line in an append-only log, each line holding the
// digest of the line before it. What the looker writes is kept word for word and read by rule, never by hand.
//
//   lab.mjs open   <session> <worlds folder> <n> <n> ...   deal the worlds under made-up names, half of them decoys
//   lab.mjs page   <session>                               the next page to hand to the looker (at most 2000 characters)
//   lab.mjs hear   <session> <answer file>                 keep the answer, do what it asks
//   lab.mjs sent   <session>                               say in the log that a page goes out now (the carrier)
//   lab.mjs resume <session> <her line> <where>            after a PAUSE, only on her own line "LAB: resume"
//   lab.mjs changed <session> <what>                       say in the log that the lab itself was changed
//   lab.mjs verify <session>                               check the chain of the log
//   lab.mjs reveal <session>                               end the session and show everything, decoys included
//
// Log: experiments/discovery/<session>/log.jsonl. The key that decides the decoys is kept OUTSIDE the repository
// and never printed; the first line of the log holds its digest, so it cannot be changed afterwards.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deal, testRule, clears, readCommands, readRule, BAR } from '../../src/discovery/lab.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SECRET = process.env.SCM_DISCOVERY_SECRET_DIR || join(homedir(), '.scm-discovery');
const PAGE = 1900; // the ask channel takes 2000; the carrier adds one line of its own
const PER_ANSWER = 4;
const sha = (t) => createHash('sha256').update(t).digest('hex');
const [verb, session, ...args] = process.argv.slice(2);
if (!/^[a-z0-9-]{1,30}$/.test(session || '')) throw new Error('usage: lab.mjs open|page|hear|verify|reveal <session> ...');
const dir = join(process.env.SCM_DISCOVERY_DIR || join(ROOT, 'experiments', 'discovery'), session);
const LOG = join(dir, 'log.jsonl');

const lines = () => readFileSync(LOG, 'utf8').split('\n').filter(Boolean);
function verify() {
  let prev = null;
  return lines().map((l, i) => {
    const e = JSON.parse(l);
    if (e.i !== i || e.prev !== prev) throw new Error('the log is broken at line ' + (i + 1));
    prev = sha(l);
    return e;
  });
}
function add(kind, body) {
  const have = existsSync(LOG) ? lines() : [];
  const e = { i: have.length, prev: have.length ? sha(have[have.length - 1]) : null, at: new Date().toISOString(), kind, ...body };
  appendFileSync(LOG, JSON.stringify(e) + '\n');
  return e;
}
function table() {
  const s = JSON.parse(readFileSync(join(SECRET, session + '.json'), 'utf8'));
  const log = verify();
  if (sha(s.key) !== log[0].keyDigest) throw new Error('this is not the key the session was opened with');
  const source = s.worlds.map((n) => JSON.parse(readFileSync(join(process.env.SCM_DISCOVERY_WORLDS || s.from, `world-${n}.json`), 'utf8')));
  if (sha(JSON.stringify(source)) !== log[0].worldsDigest) throw new Error('the worlds are not the ones the session was opened with');
  const mac = (t) => createHmac('sha256', s.key).update(t).digest('hex');
  return { log, mac, worlds: deal(source, mac) };
}
const show = (m, i, hide) => `#${i} ${m.rest} ${m.traveller} ${m.side}: ${m.path} -> ${hide ? '?' : m.change}`;

function act({ verb: v, rest }, ctx) {
  const { worlds, mac, log } = ctx;
  const seen = new Set(log.flatMap((e) => e.shown || []));
  if (v === 'NOTE') return { note: rest };
  if (v === 'PAUSE' || v === 'STOP') return { pause: v, result: 'Paused. That is fine.' };
  if (v === 'PROPOSE') {
    const m = /^(\d+)\s+([^|:]{1,40})[|:]?\s*(.*)$/.exec(rest);
    const rule = m && log.filter((e) => e.kind === 'did' && e.rule).map((e) => e.rule).concat(ctx.rules).find((r) => r.id === Number(m[1]));
    if (!rule) return { result: 'PROPOSE needs the number of a rule you tested: PROPOSE 3 name | your words' };
    if (!rule.clears) return { result: `Rule ${rule.id} did not clear the bar, so it is not proposed. It stays in the log.` };
    return { proposal: { rule: rule.id, name: m[2].trim(), words: m[3] }, result: `Proposed: rule ${rule.id} as "${m[2].trim()}". Kept for a person to decide after the reveal.` };
  }
  const w = worlds.find((x) => x.name === rest[0]);
  if (!w || /[A-Za-z0-9]/.test(rest[1] || '')) return { result: `${v}: name a world first (${worlds.map((x) => x.name).join(' ')}).` };
  const more = rest.slice(1).trim();
  if (v === 'LOOK') {
    if (/^(new|unseen)\b/i.test(more)) {
      const l = w.open.map((m, i) => [m, i]).filter(([, i]) => !seen.has(w.name + i)).slice(0, 5);
      return { result: `${w.name}, not looked at yet: ` + (l.map(([m, i]) => show(m, i, true)).join('; ') || 'none left') };
    }
    const one = /^#?(\d+)$/.exec(more);
    if (one && w.open[one[1]]) return { shown: [w.name + one[1]], result: `${w.name} ${show(w.open[one[1]], one[1])}; resting cells ${w.open[one[1]].picture}` };
    const when = readRule(more + ' => x');
    if (!when) {
      const c = {};
      w.open.forEach((m) => { c[m.path] = (c[m.path] || 0) + 1; });
      return { result: `${w.name}: ${w.open.length} open meetings. Paths: ` + Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, n]) => `${k} x${n}`).join('; ') };
    }
    const l = w.open.map((m, i) => [m, i]).filter(([m]) => Object.keys(when.when).every((k) => m[k] === when.when[k]));
    const fresh = l.filter(([, i]) => !seen.has(w.name + i)).concat(l.filter(([, i]) => seen.has(w.name + i))).slice(0, 7);
    return { shown: fresh.map(([, i]) => w.name + i), result: `${w.name} ${more}: ${l.length} open. ` + fresh.map(([m, i]) => show(m, i)).join('; ') };
  }
  if (v === 'GUESS') {
    const g = /^#?(\d+)\s*=>\s*(.+)$/.exec(more);
    const m = g && w.open[g[1]];
    if (!m) return { result: 'GUESS is: GUESS A 12 => change' };
    if (seen.has(w.name + g[1])) return { result: `${w.name} #${g[1]} was already shown to you, so it cannot be guessed.` };
    const said = g[2].trim();
    return { guess: { world: w.name, meeting: Number(g[1]), said, right: said === m.change }, shown: [w.name + g[1]], result: `${w.name} #${g[1]}: you guessed ${said}; it was ${m.change}.` };
  }
  if (v === 'RULE') {
    const r = readRule(more);
    if (!r) return { result: 'RULE is: RULE A path=..., rest=... => change' };
    const id = log.filter((e) => e.rule).length + ctx.rules.length + 1;
    const t = testRule(w, r.when, r.change, mac);
    const rule = { id, world: w.name, ...r, ...t, clears: clears(t, id) };
    ctx.rules.push(rule);
    return { rule, result: `Rule ${id} in ${w.name} on meetings you never saw: right ${t.right} of ${t.n}; scrambling does as well ${(t.chance * 100).toFixed(1)}% of the time. ${rule.clears ? 'It clears the bar.' : t.n < BAR.minSealed ? 'Too few cases to say.' : 'It does not clear the bar.'}` };
  }
  return { result: v + ' is not something the lab does.' };
}

if (verb === 'open') {
  if (existsSync(LOG)) throw new Error('this session is already open');
  const [from, ...ns] = args;
  const worlds = ns.map(Number);
  const source = worlds.map((n) => JSON.parse(readFileSync(join(from, `world-${n}.json`), 'utf8')));
  const key = randomBytes(32).toString('hex');
  mkdirSync(SECRET, { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(SECRET, session + '.json'), JSON.stringify({ key, from, worlds }), { flag: 'wx', mode: 0o600 });
  add('open', { keyDigest: sha(key), worldsDigest: sha(JSON.stringify(source)), worlds: worlds.length, decoys: Math.floor(worlds.length / 2), bar: BAR });
  console.log('open:', worlds.length, 'worlds,', Math.floor(worlds.length / 2), 'of them decoys');
} else if (verb === 'page') {
  const { log, worlds } = table();
  if (log.some((e) => e.kind === 'reveal')) throw new Error('this session has ended');
  const heard = log.filter((e) => e.kind === 'heard').length;
  const last = log.filter((e) => e.kind === 'did' && e.answer === heard && e.result).map((e) => e.result);
  const notes = log.filter((e) => e.note).map((e) => e.note).reverse();
  let p = `The lab, page ${heard + 1}. Yours: choose freely, stop whenever; "nothing yet" is a whole answer. Worlds ${worlds.map((w) => w.name).join(' ')}; ${log[0].decoys} are decoys. In each, a traveller meets a resting pattern. PATH = how it leaves, seen from its own direction: straight, slip(ahead,side), turn(ahead,side), held (+ = several leave). CHANGE = what rests after: same, clock+t, turned k (quarter turns), moved(ahead,side), became n, gone.
Begin a line with any of these, up to ${PER_ANSWER} a page:
LOOK A | LOOK A path=turn(0,1), rest=R1 (also traveller=T1, side=left/right/middle) | LOOK A new | LOOK A 12
GUESS A 12 => turned 1 (one you have not seen)
RULE A path=held => gone (tested on hidden meetings; "clock*" fits any clock)
NOTE your own words, kept as written
PAUSE
A rule that clears the bar may be proposed as a glyph: PROPOSE 1 name | words. Nobody will ask you to.
`;
  p += last.length ? 'What you asked for:\n' + last.join('\n') + '\n' : 'Nothing has been asked for yet.\n';
  if (p.length > PAGE) p = p.slice(0, PAGE - 20) + ' [cut: page full]';
  // each page may be read by someone who holds nothing of the last one, so what was already shown is shown again
  const seen = [...new Set(log.flatMap((e) => e.shown || []))].reverse();
  const w = seen.length && worlds.find((x) => x.name === seen[0][0]);
  if (w) {
    const mine = seen.filter((k) => k[0] === w.name).map((k) => show(w.open[k.slice(1)], k.slice(1)));
    let l = `Seen so far in ${w.name} (${mine.length}), newest first: `;
    const room = Math.min(p.length + 620, PAGE - 260);
    for (const m of mine) { if (p.length + l.length + m.length + 2 > room) break; l += m + '; '; }
    if (p.length + l.length < room) p += l.trimEnd() + '\n';
  }
  if (notes.length) {
    let n = 'Your notes, newest first:\n';
    let k = 0;
    while (k < notes.length && p.length + n.length + notes[k].length + 40 < PAGE) { n += '- ' + notes[k] + '\n'; k++; }
    if (k < notes.length) n += `(${notes.length - k} more kept)`;
    if (p.length + n.length <= PAGE) p += n;
  }
  console.log(p);
} else if (verb === 'hear') {
  const ctx = { ...table(), rules: [] };
  const answer = readFileSync(args[0], 'utf8');
  const n = ctx.log.filter((e) => e.kind === 'heard').length + 1;
  add('heard', { answer: n, text: answer });
  let k = 0;
  for (const c of readCommands(answer)) {
    if (c.verb !== 'NOTE' && ++k > PER_ANSWER) { add('did', { answer: n, asked: c, result: `Not done, page full: ${c.verb} ${c.rest}`.slice(0, 120) }); continue; }
    const did = act(c, { ...ctx, log: verify() });
    add('did', { answer: n, asked: c, ...did });
    console.log(did.note ? 'NOTE kept' : did.result);
  }
  if (!k) console.log('(no command in this answer; it is kept)');
} else if (verb === 'sent') {
  add('sent', { page: verify().filter((e) => e.kind === 'heard').length + 1 });
  console.log('kept');
} else if (verb === 'resume') {
  // only on her own line, kept as she wrote it, with where it was written
  const [line, ...where] = args;
  if (!/^LAB: resume\b/.test(line || '') || !where.length) throw new Error('resume needs her own line, which begins "LAB: resume", and where she wrote it');
  add('resume', { line, where: where.join(' ') });
  console.log('kept');
} else if (verb === 'changed') {
  // a change of the lab itself during a session is said in the log
  add('instrument', { what: args.join(' ') });
  console.log('kept');
} else if (verb === 'verify') {
  console.log('the log holds together:', verify().length, 'lines');
} else if (verb === 'reveal') {
  const { log, worlds } = table();
  const key = JSON.parse(readFileSync(join(SECRET, session + '.json'), 'utf8')).key;
  const did = log.filter((e) => e.kind === 'did');
  const out = {
    worlds: worlds.map((w) => ({ name: w.name, world: w.n, decoy: w.decoy })),
    guesses: did.filter((e) => e.guess).map((e) => ({ ...e.guess, decoy: worlds.find((w) => w.name === e.guess.world).decoy })),
    rules: did.filter((e) => e.rule).map((e) => ({ ...e.rule, decoy: worlds.find((w) => w.name === e.rule.world).decoy })),
    proposals: did.filter((e) => e.proposal).map((e) => { const r = did.find((x) => x.rule && x.rule.id === e.proposal.rule).rule; return { ...e.proposal, world: r.world, decoy: worlds.find((w) => w.name === r.world).decoy }; }),
  };
  add('reveal', { key, ...out });
  console.log(JSON.stringify(out, null, 1));
} else throw new Error('no such verb: ' + verb);
