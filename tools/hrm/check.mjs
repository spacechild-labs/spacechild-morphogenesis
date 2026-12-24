// The memory adapter, part 3: does the memory bring back the right descriptor? Contract: docs/HRM.md.
//   node tools/hrm/check.mjs --store <new folder> --bin <kannaka> --model <weights> --out <result.json>
// The questions, the fillers and the pass mark are experiments/hrm/check-v0.1.json, committed before the first run.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { digestFileText } from '../../src/kernel/digest.js';
import { DescriptorError, ROOT, buildDescriptors, isMain } from './descriptors.mjs';
import { load, recall, remember, withdraw } from './store.mjs';

const words = (t) => new Set(t.toLowerCase().match(/[a-z]+/g));
/** The plain rival: the text that shares most words with the question, for its length (the first one on a tie). */
export function byWords(question, texts) {
  const q = words(question);
  let best = 0;
  let top = -1;
  texts.forEach((t, i) => {
    const w = words(t);
    let same = 0;
    for (const x of q) if (w.has(x)) same += 1;
    const s = same / Math.sqrt(q.size * w.size);
    if (s > top) { top = s; best = i; }
  });
  return best;
}

export function judge({ memoryRight, wordsRight, of, exact, withdrawn }) {
  return memoryRight >= 8 && of === 10 && memoryRight >= wordsRight && exact && withdrawn;
}

export function runCheck(opts) {
  const text = readFileSync(join(ROOT, 'experiments', 'hrm', 'check-v0.1.json'), 'utf8');
  const plan = JSON.parse(text);
  const descriptors = buildDescriptors();
  const { s, written } = load(opts, descriptors);
  for (const t of plan.fillers) remember(s, t);
  const all = descriptors.map((d) => d.text).concat(plan.fillers);
  const answers = recall(s, plan.questions.map((q) => q.ask), all.length);
  const rows = plan.questions.map((q, i) => {
    const want = written.find((w) => w.id === q.id).memory;
    const at = answers[i].findIndex((r) => r.id === want);
    const rival = byWords(q.ask, all);
    const first = written.find((w) => answers[i][0] && w.memory === answers[i][0].id);
    return { id: q.id, place: at < 0 ? null : at + 1, first: first ? first.id : 'a filler', words: rival < descriptors.length ? descriptors[rival].id : 'a filler' };
  });
  const back = new Map(answers.flat().map((r) => [r.id, r.content]));
  const exact = written.every((w) => back.get(w.memory) === descriptors.find((d) => d.id === w.id).text);
  const withdrawn = withdraw({ ...opts, store: s.store }) === descriptors.length;
  const out = {
    schema: 'scm/hrm-check-result/0.1', planDigest: digestFileText(text), store: 'experiment store, synthetic and research text only',
    program: createHash('sha256').update(readFileSync(opts.bin)).digest('hex'), encoder: createHash('sha256').update(readFileSync(opts.model)).digest('hex'),
    descriptors: descriptors.length, fillers: plan.fillers.length, of: rows.length,
    memoryRight: rows.filter((r) => r.place === 1).length, wordsRight: rows.filter((r) => r.words === r.id).length, exact, withdrawn, rows,
  };
  out.pass = judge(out);
  return out;
}

if (isMain(import.meta.url)) {
  const o = {};
  for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  if (!o.store || !o.bin || !o.model || !o.out || existsSync(o.out)) { console.error('usage: check.mjs --store <new folder> --bin <kannaka> --model <weights> --out <new file>'); process.exit(3); }
  try {
    const r = runCheck(o);
    writeFileSync(o.out, JSON.stringify(r, null, 2) + '\n');
    console.log((r.pass ? 'PASS' : 'NOT PASSED') + ': the memory ' + r.memoryRight + ' of ' + r.of + ', shared words ' + r.wordsRight + ' of ' + r.of + ', exact ' + r.exact + ', withdrawn ' + r.withdrawn);
  } catch (e) {
    if (!(e instanceof DescriptorError)) throw e;
    console.error(e.message);
    process.exit(2);
  }
}
