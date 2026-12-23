// Merge the shard files of a sweep into one data file per part, in plan order.
//   node tools/sweep/merge.mjs --in <dir with e1a.*.jsonl, e1b.*.jsonl, e2.*.jsonl> --out experiments/reports/e1-e2-v0.1-train
// Refuses to write unless every planned line is present exactly once.
// Round-one tool: the data it merges is the dry run of protocol e1-e2-v0.1, excluded from evidence. OWNER: builder C.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { e1Runs, e2Runs, e1BitsGroups } from './plan.mjs';

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const dirIn = arg('in');
const dirOut = arg('out');
if (!dirIn || !dirOut) { console.error('usage: node tools/sweep/merge.mjs --in <dir> --out <dir>'); process.exit(3); }
mkdirSync(dirOut, { recursive: true });
const expected = { e1a: e1Runs().length, e1b: e1BitsGroups().length, e2: e2Runs().length };
for (const part of Object.keys(expected)) {
  const lines = [];
  for (const f of readdirSync(dirIn)) {
    if (!f.startsWith(part + '.') || !f.endsWith('.jsonl')) continue;
    for (const l of readFileSync(join(dirIn, f), 'utf8').split('\n')) if (l) lines.push({ i: JSON.parse(l).i, text: l });
  }
  lines.sort((a, b) => a.i - b.i);
  if (lines.length !== expected[part] || lines.some((l, k) => l.i !== k)) {
    console.error(part + ': expected ' + expected[part] + ' lines numbered 0.., found ' + lines.length + '. Nothing written for this part.');
    process.exitCode = 1;
    continue;
  }
  writeFileSync(join(dirOut, part + '.jsonl'), lines.map((l) => l.text + '\n').join(''));
  console.log(part + ': ' + lines.length + ' lines');
}
