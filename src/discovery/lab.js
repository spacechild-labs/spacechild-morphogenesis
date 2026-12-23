// The lab: a handful of worlds under made-up names, some of them decoys, and what may be asked of them.
// Pure: no files, no clock. The caller supplies `mac(text) -> hex`, a keyed digest; the key is what is secret.
//
// Every different meeting of a world is in one of two halves: OPEN (may be looked at) or SEALED (used only to
// test a rule). In a decoy world the change shown with a meeting belongs to another meeting of that world with
// the same number of resting cells before and after, so counting cells does not give a decoy away. The same
// question always gets the same answer, in a decoy too.

/** The bar a rule has to clear before it can be proposed as a glyph. Fixed here before any session. */
export const BAR = Object.freeze({ minSealed: 5, minRight: 0.8, maxChance: 0.05, scrambles: 2000 });
// maxChance is after multiplying by the number of rules tested so far in the session.

/** A quick generator (mulberry32) started from the keyed digest of a text: below(n) is 0 to n-1. */
function generator(mac, text) {
  let a = parseInt(mac(text).slice(0, 8), 16);
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}
export function orderBy(mac, tag, list, id) {
  return list.map((v) => [mac(tag + ':' + id(v)), v]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((p) => p[1]);
}
const stratum = (m) => m.before + '>' + m.after;

function dealWithin(list, pick) {
  const groups = new Map();
  list.forEach((m, i) => { const k = stratum(m); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
  const out = new Array(list.length);
  for (const [k, idx] of groups) { const to = pick(idx, k); idx.forEach((i, j) => { out[i] = list[to[j]].change; }); }
  return out;
}

/**
 * @param {{n:number, meetings:{key,rest,traveller,side,path,change,before,after,picture}[]}[]} source
 * @returns {{name, n, decoy, open: object[], sealed: object[]}[]}
 */
export function deal(source, mac) {
  const mixed = orderBy(mac, 'world', source, (w) => w.n);
  return mixed.map((w, i) => {
    const decoy = i < Math.floor(mixed.length / 2);
    const ms = orderBy(mac, 'meeting' + w.n, w.meetings, (m) => m.key);
    const shown = decoy
      ? dealWithin(ms, (idx, k) => orderBy(mac, 'scramble' + w.n + k, idx, (x) => x))
      : ms.map((m) => m.change);
    const all = ms.map((m, j) => ({ ...m, change: shown[j], truth: m.change }));
    const half = Math.ceil(all.length / 2);
    return { n: w.n, decoy, open: all.slice(0, half), sealed: all.slice(half) };
  })
    // names are given in another order, so that a name says nothing about being a decoy
    .map((w) => [mac('name' + w.n), w]).sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([, w], i) => ({ name: 'ABCDEFGHIJ'[i], ...w }));
}

const fits = (m, when) => Object.keys(when).every((k) => m[k] === when[k]);
const gives = (m, change) => m.change === change || (change.endsWith('*') && m.change.startsWith(change.slice(0, -1)));

/**
 * Test "when these hold, the change is this" on the sealed half.
 * chance = how often a scramble of the world's sealed half (same cell counts) does at least as well.
 */
export function testRule(world, when, change, mac) {
  const hit = world.sealed.map((m) => fits(m, when));
  const n = hit.filter(Boolean).length;
  const right = world.sealed.filter((m, i) => hit[i] && gives(m, change)).length;
  let c = 0;
  const below = generator(mac, 'test|' + world.name + JSON.stringify(when) + change);
  for (let s = 0; s < BAR.scrambles && n; s++) {
    const cs = dealWithin(world.sealed, (idx) => {
      const a = idx.slice();
      for (let j = a.length - 1; j > 0; j--) { const r = below(j + 1); [a[j], a[r]] = [a[r], a[j]]; }
      return a;
    });
    if (cs.filter((x, i) => hit[i] && gives({ change: x }, change)).length >= right) c++;
  }
  return { n, right, chance: n ? (c + 1) / (BAR.scrambles + 1) : 1 };
}
/** tries = rules tested in this session so far, this one included: the more tries, the stricter. */
export function clears(result, tries) {
  return result.n >= BAR.minSealed && result.right / result.n >= BAR.minRight && result.chance * tries <= BAR.maxChance;
}

const LINE = /^\s*(?:[-*>]\s*)?\**(LOOK|GUESS|ANSWER|RULE|NOTE|PROPOSE|PAUSE|STOP)\b\**:?\s*(.*)$/;
/** The commands in an answer, read by rule. All other text is talk; it is kept, and does nothing. */
export function readCommands(answer) {
  return String(answer).split('\n').map((l) => LINE.exec(l)).filter(Boolean).map((m) => ({ verb: m[1], rest: m[2].trim() }));
}
/** "path=turn(0,1), rest=R2 => turned 1" */
export function readRule(text) {
  const [left, right] = text.split('=>').map((s) => s && s.trim());
  if (!left || !right) return null;
  const when = {};
  for (const m of left.matchAll(/(path|rest|traveller|side)\s*=\s*([^=]+?)\s*(?=,\s*(?:path|rest|traveller|side)\s*=|$)/g)) when[m[1]] = m[2];
  return Object.keys(when).length ? { when, change: right.replace(/[.`]+$/, '') } : null;
}
