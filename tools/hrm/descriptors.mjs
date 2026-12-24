// The memory adapter, part 1: research descriptors (FR-14). Contract: docs/HRM.md.
// A descriptor is one sentence or two about a finished experiment of this project, with the file it rests on.
// The list below is the whole allowlist. Nothing else of the repository can become a descriptor: no run, no
// trace, no play, no candidate, no label. The adapter reads this repository and never reads a memory store.
//
//   node tools/hrm/descriptors.mjs --out <file.jsonl>      write them
//   node tools/hrm/descriptors.mjs                         print them for a person to read

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { canonicalJson, digestFileText } from '../../src/kernel/digest.js';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SCHEMA = 'scm/research-descriptor/0.1';
export const STANDINGS = Object.freeze(['tested under a protocol', 'closed without a run', 'development, not evidence', 'about the project']);
const KEYS = ['id', 'schema', 'source', 'sourceDigest', 'standing', 'text'];
const LEAD = 'SpaceChild Morphogenesis, synthetic data only. ';

const E12 = 'experiments/reports/e1-e2-v0.3/train/analysis.json';
const KUTE = 'experiments/reports/kute-utility-v0.1/pass/analysis.json';
const CLOSING = 'docs/CLOSING.md';

export class DescriptorError extends Error {
  constructor(code, message) { super(code + ': ' + message); this.code = code; }
}
const refuse = (code, message) => { throw new DescriptorError(code, message); };

const f = (v) => v.toFixed(3);
function nul(analysis, law) {
  const p = analysis[law].primary.steps.dt;
  if (p.verdict !== 'no difference') refuse('E_HRM_SOURCE', 'the sealed result of ' + law + ' is not the one this text was written for');
  return 'mean difference ' + f(p.mean) + ', interval ' + f(p.lo) + ' to ' + f(p.hi) + ', ' + p.n + ' seeds';
}
function brotli(analysis) {
  const long = analysis.kute.groups.find((g) => g.group === 'e0-walk').units.long;
  if (analysis.kute.groups.some((g) => Object.values(g.units).some((u) => u.belowBestCompressed))) refuse('E_HRM_SOURCE', 'the sealed KUTE result is not the one this text was written for');
  return long.wireBytes + ' bytes against ' + long.bestCompressed.bytes + ' for Brotli on the long runs of the reversible fold';
}

const LIST = [
  { id: 'aim', source: CLOSING, standing: 'about the project', text: () => 'It is a small, exactly repeatable laboratory that asks whether the pattern of seven points and seven lines does anything that other patterns of the same size do not.' },
  { id: 'e1-null', source: E12, standing: 'tested under a protocol', text: (a) => 'Under the settling law, in which seven values run downhill in energy, no difference was shown between the seven lines and shuffled lines in how many triples stay unsatisfied (' + nul(a, 'e1') + '). This is the weaker of the two nulls.' },
  { id: 'e2-null', source: E12, standing: 'tested under a protocol', text: (a) => 'Under the phase law, in which seven clocks pull on each other, no difference was shown between the seven lines and shuffled lines in how well the clocks keep step (' + nul(a, 'e2') + '). This is the firmer of the two nulls.' },
  { id: 'kute-null', source: KUTE, standing: 'tested under a protocol', text: (a) => 'A learned KUTE vocabulary did not make the event streams cheaper to send: ' + brotli(a) + '. KUTE is useful here for exchange, not for saving space.' },
  { id: 'e3-closed', source: CLOSING, standing: 'closed without a run', text: () => 'Whether the shape of a growing graph can be read beyond its size was never put to the test: on practice data the size alone already gave the answer, so no outcome would have settled it.' },
  { id: 'e4-closed', source: CLOSING, standing: 'closed without a run', text: () => 'Seven sites cannot repair lost bits better than an error-correcting code of equal size. That follows from arithmetic, so the planned erasure experiment was not run.' },
  { id: 'calibration-closed', source: CLOSING, standing: 'closed without a run', text: () => 'How often the decision rule cries wolf on real runs is not known. The check that would have measured it was dropped, because the rule it belonged to is retired.' },
  { id: 'signs', source: CLOSING, standing: 'development, not evidence', text: () => 'A full count over every choice of plus and minus signs on the seven lines found none that stores four bits as safely as the Hamming code. The best recover 288 of 336.' },
  { id: 'crowding', source: CLOSING, standing: 'development, not evidence', text: () => 'A second growth law, in which bodies meet and block each other, missed the bar set for it: late in the run 81 percent of pairs still differed, and 90 percent was asked.' },
  { id: 'no-candidate', source: CLOSING, standing: 'about the project', text: () => 'The first version closed with no candidate sign and no claim about physics, memory, mind or meaning.' },
];

const PRIVATE = [
  [/[\w.+-]+@[\w-]+\.\w/, 'an address'], [/https?:|www\./i, 'a link'], [/\b\d{1,3}(?:\.\d{1,3}){3}\b/, 'a network address'],
  [/[A-Za-z]:[\\/]|\/(?:home|srv|etc|Users)\//, 'a path of a machine'], [/\bkannaka\b/i, 'the name of a person'],
  [/\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/i, 'a seed or a digest'], [/scm\.label|scm\.play/, 'a label or play'],
];

/** Refuses anything that is not exactly a descriptor. The loader calls it again on what it reads. */
export function checkDescriptor(d) {
  if (!d || typeof d !== 'object' || Object.keys(d).sort().join() !== KEYS.join()) refuse('E_HRM_FIELDS', 'a descriptor has exactly the fields ' + KEYS.join(', '));
  if (d.schema !== SCHEMA) refuse('E_HRM_FIELDS', 'schema is ' + SCHEMA);
  const known = LIST.find((x) => x.id === d.id);
  if (!known) refuse('E_HRM_NOT_LISTED', 'only the descriptors listed in this file exist: ' + d.id);
  if (d.source !== known.source || d.standing !== known.standing || !STANDINGS.includes(d.standing)) refuse('E_HRM_FIELDS', d.id + ': source or standing changed');
  if (typeof d.text !== 'string' || !d.text.startsWith(LEAD) || !d.text.includes('(' + d.standing + ')') || d.text.length > 500 || /[^\x20-\x7e]/.test(d.text)) refuse('E_HRM_TEXT', d.id + ': the text is not in the allowed form');
  for (const [re, what] of PRIVATE) if (re.test(d.text)) refuse('E_HRM_PRIVATE', d.id + ': the text holds ' + what);
  return d;
}

/** Every descriptor, made fresh from the files it rests on. */
export function buildDescriptors(root = ROOT) {
  return LIST.map((x) => {
    const file = readFileSync(join(root, x.source), 'utf8');
    const body = x.text(x.source.endsWith('.json') ? JSON.parse(file) : null);
    return checkDescriptor({ id: x.id, schema: SCHEMA, source: x.source, sourceDigest: digestFileText(file), standing: x.standing, text: LEAD + body + ' (' + x.standing + ')' });
  });
}

/** The descriptors must be the ones this checkout makes, word for word: a file edited by hand is refused. */
export function checkAll(list, root = ROOT) {
  list.forEach(checkDescriptor);
  if (canonicalJson(list) !== canonicalJson(buildDescriptors(root))) refuse('E_HRM_STALE', 'the descriptors are not the ones this checkout makes');
  return list;
}

export const isMain = (url) => !!process.argv[1] && url === pathToFileURL(process.argv[1]).href;
if (isMain(import.meta.url)) {
  const list = buildDescriptors();
  const at = process.argv.indexOf('--out');
  if (at > 0) writeFileSync(process.argv[at + 1], list.map((d) => canonicalJson(d) + '\n').join(''));
  else for (const d of list) console.log('- ' + d.text);
}
