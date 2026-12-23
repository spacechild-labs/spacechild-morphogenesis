// KUTE corpora: the recipe of the dry run, and the corpus of protocol kute-utility-v0.1. Node only.
//
//   node tools/kute/corpus.mjs digests --check        the manifests of the protocol corpus against the fixture (no run is made);
//                                                     REFUSED until the grants of the protocol exist: the door refuses the seeds
//   node tools/kute/corpus.mjs digests --write        write the fixture; refused when the file exists, and until the grants
//   node tools/kute/corpus.mjs build --work <folder> --dev     build the development corpus (seeds dd......, short runs)
//   node tools/kute/corpus.mjs build --work <folder>           build the protocol corpus; REFUSED until the protocol gate passes
//
// Every run goes through the real command line (scm run, scm replay --verify, scm export), one corpus file
// and one symbol file per run. Synthetic inputs only. A corpus file holds observed symbols; labels stay in
// the run folder.
//
// ORDER. A corpus whose seeds are all development seeds is built freely. Anything else must be KUTE_SPEC
// itself, and is built only when tools/protocol/verify.mjs passes for kute-utility-v0.1 (the text, its
// digest and the freeze record committed and pushed). The refusal has a name and nothing is written.
// `digests` builds and validates manifests and digests them. It makes no run: no step is taken.
//
// Exit codes: 0 done; 1 a check failed; 3 usage; 4 refused by the order rule.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRng, hexToSeed } from '../../src/prng.js';
import { ERR, LAW, SCHEMA, SYM } from '../../src/kernel/contracts.js';
import { ScmError } from '../../src/kernel/errors.js';
import { canonicalJson, digestText, digestFileText } from '../../src/kernel/digest.js';
import { makeManifest, modelDigest } from '../../src/kernel/manifest2.js';
import { OPS } from '../../src/kernel/e0/ops.js';
import { KUTE_SPEC, KUTE_SPLITS, KUTE_LENGTHS, KUTE_KICK_EVERY, KUTE_KICK_DELTAS } from '../../src/kernel/protocols/kute-utility-v0.1.js';
import { verify } from '../protocol/verify.mjs';
import { main as scm } from '../../scripts/scm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---------------------------------------------------------------- the dry run's corpus (tools/kute/dry-run.mjs)

export const WALK_TICKS = 24;
// Two lists with no seed in common. They choose INPUTS (start bits and folds); E0 itself draws nothing.
export const TRAIN_SEEDS = Object.freeze(['c0de0001', 'c0de0002', 'c0de0003', 'c0de0004', 'c0de0005', 'c0de0006',
  'c0de0007', 'c0de0008', 'c0de0009', 'c0de000a', 'c0de000b', 'c0de000c']);
export const EVAL_SEEDS = Object.freeze(['e7a10001', 'e7a10002', 'e7a10003', 'e7a10004', 'e7a10005', 'e7a10006']);

/**
 * A seeded E0 walk. Exact recipe: root = createRng(hexToSeed(seed));
 *   start: r = root.fork('kute-init'); site i (1..7) is on when r.int(2) === 1;
 *   folds: r = root.fork('kute-walk'); for tick 0..ticks-1: k = r.int(28); k < 21 applies OPS[k]; otherwise the tick is idle.
 */
function walk(root, ticks) {
  const ri = root.fork('kute-init');
  let initBits = '';
  for (let i = 0; i < 7; i++) initBits += ri.int(2) === 1 ? '1' : '0';
  const rw = root.fork('kute-walk');
  const events = [];
  for (let t = 0; t < ticks; t++) {
    const k = rw.int(28);
    if (k < 21) events.push({ tick: t, kind: 'fold', a: OPS[k].a, b: OPS[k].b, c: OPS[k].target });
  }
  return { initBits, events };
}

/** One run of the dry run's corpus: a walk of 24 ticks on the seven reference lines. */
export function corpusRun(seed) {
  const w = walk(createRng(hexToSeed(seed)), WALK_TICKS);
  const inputs = { schema: SCHEMA.INPUT, events: w.events };
  const manifest = makeManifest({
    modelId: 'kute-e0-' + seed,
    lawId: LAW.E0,
    seed,
    maxTicks: WALK_TICKS,
    parameters: { initBits: w.initBits, pairTopology: 'none', tripleTopology: 'fano' },
    protocolDigest: null, // the corpus is a tooling dry run, not a run under a frozen protocol
  }, inputs);
  return { manifest, inputs };
}

function quiet() {}

function must(code, what) {
  if (code !== 0) throw new Error(what + ' failed with exit code ' + code);
}

/**
 * One run through the command line: scm run, scm replay --verify, scm export. Writes
 * <work>/manifests/<modelId>.json and .inputs.json, <work>/runs/<modelId>/ and
 * <work>/corpus/<sub>/<modelId>.jsonl and .symbols.txt.
 * @param {string} work
 * @param {string} sub      folder under corpus/, with "/" for more than one level
 * @param {{manifest: Object, inputs: Object}} run
 */
export function buildRun(work, sub, run) {
  const { manifest, inputs } = run;
  const seed = manifest.seed;
  mkdirSync(join(work, 'manifests'), { recursive: true });
  mkdirSync(join(work, 'corpus', sub), { recursive: true });
  const mPath = join(work, 'manifests', manifest.modelId + '.json');
  writeFileSync(mPath, canonicalJson(manifest) + '\n');
  writeFileSync(mPath.replace(/\.json$/, '.inputs.json'), canonicalJson(inputs) + '\n');
  const runDir = join(work, 'runs', manifest.modelId);
  must(scm(['run', '--manifest', mPath, '--out', runDir, '--force'], quiet), 'scm run ' + seed);
  must(scm(['replay', join(runDir, 'manifest.json'), '--verify'], quiet), 'scm replay --verify ' + seed);
  const corpus = join(work, 'corpus', sub, manifest.modelId + '.jsonl');
  const symbolsFile = join(work, 'corpus', sub, manifest.modelId + '.symbols.txt');
  must(scm(['export', '--run', runDir, '--format', 'kute-jsonl', '--out', corpus, '--symbols-out', symbolsFile], quiet), 'scm export ' + seed);
  const symbols = readFileSync(symbolsFile, 'utf8').split('\n').filter(Boolean);
  const annotations = readFileSync(join(runDir, 'annotations.jsonl'), 'utf8');
  return { seed, modelId: manifest.modelId, corpus, symbols, text: readFileSync(corpus, 'utf8'), annotationLines: annotations.split('\n').filter(Boolean).length };
}

/** True when a run's symbols begin and end with the boundary symbols and hold them nowhere else. */
export function boundariesOk(symbols) {
  return symbols[0] === SYM.RUN_BEGIN && symbols[symbols.length - 1] === SYM.RUN_END
    && symbols.filter((s) => s === SYM.RUN_BEGIN || s === SYM.RUN_END).length === 2;
}

// ---------------------------------------------------------------- the corpus of protocol kute-utility-v0.1

export const PROTOCOL_ID = 'kute-utility-v0.1';
export const FIXTURE = 'experiments/fixtures/kute-corpus-digests.json';
export const FIXTURE_SCHEMA = 'scm/kute-corpus-digests/0.1';
const DEV_SEED = /^dd[0-9a-f]{6}$/;

/** A refusal of this tool, with a name. */
export class KuteRefusal extends Error {
  constructor(name, message) {
    super(name + ': ' + message);
    this.refusal = name;
  }
}

/**
 * The development corpus: the groups of KUTE_SPEC with shorter runs, on development seeds dd000001 and up.
 * Three fit runs short and one long, two select short and one long, two evaluation short and two long, per group.
 */
export function devSpec() {
  const counts = { fit: [3, 1], select: [2, 1], evaluation: [2, 2] };
  const ticks = { walk: { short: 24, long: 240 }, kick: { short: 200, long: 800 } };
  let n = 0;
  const groups = KUTE_SPEC.groups.map((g) => {
    const seeds = {};
    for (const split of KUTE_SPLITS) {
      seeds[split] = {};
      KUTE_LENGTHS.forEach((length, i) => {
        seeds[split][length] = Array.from({ length: counts[split][i] }, () => { n += 1; return 'dd' + n.toString(16).padStart(6, '0'); });
      });
    }
    return { id: g.id, lawId: g.lawId, recipe: g.recipe, dt: g.dt, parameters: g.parameters, ticks: ticks[g.recipe], seeds };
  });
  return { id: 'kute-development', groups };
}

/**
 * One run of a group. Exact recipe (protocol text, section 2): root = createRng(hexToSeed(seed));
 *   walk: as corpusRun, with the number of ticks given;
 *   kick: r = root.fork('kute-kick'); at every tick that is a multiple of 50, above 0 and below `ticks`:
 *         site = r.int(7) + 1, then delta = [-1, -0.5, 0.5, 1][r.int(4)], one perturb event.
 * The manifest carries protocolDigest null. Building it makes no run.
 */
export function unitRun(group, seed, ticks) {
  const root = createRng(hexToSeed(seed));
  let parameters = group.parameters;
  let events;
  if (group.recipe === 'walk') {
    const w = walk(root, ticks);
    parameters = Object.assign({ initBits: w.initBits }, group.parameters);
    events = w.events;
  } else if (group.recipe === 'kick') {
    const r = root.fork('kute-kick');
    events = [];
    for (let t = KUTE_KICK_EVERY; t < ticks; t += KUTE_KICK_EVERY) {
      const site = r.int(7) + 1;
      events.push({ tick: t, kind: 'perturb', site, delta: KUTE_KICK_DELTAS[r.int(KUTE_KICK_DELTAS.length)] });
    }
  } else {
    throw new KuteRefusal('unknown-recipe', 'group ' + group.id + ' names the recipe ' + String(group.recipe));
  }
  const inputs = { schema: SCHEMA.INPUT, events };
  const partial = { modelId: 'kute-' + group.id + '-' + seed, lawId: group.lawId, seed, maxTicks: ticks, parameters, protocolDigest: null };
  if (group.dt !== null) partial.dt = group.dt;
  return { manifest: makeManifest(partial, inputs), inputs };
}

/** Refuses ('mixed-topology') a group whose runs do not all carry one topologyDigest: a vocabulary is never shared across topologies. */
export function oneTopology(groupId, manifests) {
  if (new Set(manifests.map((m) => m.topologyDigest)).size > 1) {
    throw new KuteRefusal('mixed-topology', 'group ' + groupId + ' holds runs of more than one topology; a vocabulary is never shared across topologies');
  }
}

/** Every run of a corpus, in order of group, split, length and seed. Builds manifests; makes no run. */
export function corpusPlan(spec) {
  const out = [];
  const seen = new Set();
  for (const g of spec.groups) {
    const first = out.length;
    for (const split of KUTE_SPLITS) for (const length of KUTE_LENGTHS) for (const seed of g.seeds[split][length]) {
      if (seen.has(seed)) throw new KuteRefusal('seed-twice', 'seed ' + seed + ' is listed twice; the splits must share no seed');
      seen.add(seed);
      const run = unitRun(g, seed, g.ticks[length]);
      out.push({ group: g.id, lawId: g.lawId, split, length, seed, manifest: run.manifest, inputs: run.inputs });
    }
    oneTopology(g.id, out.slice(first).map((u) => u.manifest));
  }
  return out;
}

/** corpusPlan, with the door's refusal of a reserved seed under this tool's own name ('not-released'). */
export function planOrRefuse(spec) {
  try {
    return corpusPlan(spec);
  } catch (err) {
    if (err instanceof ScmError && (err.code === ERR.HELD_OUT_SEED || err.code === ERR.SEED_NOT_RELEASED)) {
      throw new KuteRefusal('not-released', 'the door of the kernel refuses a corpus seed (' + err.code + '); no manifest is built on a corpus seed before the grants of ' + PROTOCOL_ID + ' are in src/kernel/protocols/grants.js');
    }
    throw err;
  }
}

/**
 * The frozen split as data: one line per run with the digests of its manifest, its inputs and its topology. No run is made.
 * @param {Object} spec
 * @param {Object[]} [plan] corpusPlan(spec), when the caller has it already
 */
export function splitDigests(spec, plan) {
  return {
    schema: FIXTURE_SCHEMA,
    corpus: spec.id,
    note: 'Digests of what is to be run (manifest, inputs, topology), made without any run. The digests of the corpus files are written by the first build.',
    runs: (plan || corpusPlan(spec)).map((u) => ({
      group: u.group, split: u.split, length: u.length, seed: u.seed,
      modelDigest: modelDigest(u.manifest), inputDigest: u.manifest.inputDigest, topologyDigest: u.manifest.topologyDigest,
    })),
  };
}

/** The fixture file: a small header, then one line per run. */
export function fixtureText(spec, plan) {
  const d = splitDigests(spec, plan);
  return '{\n  "schema": ' + JSON.stringify(d.schema) + ',\n  "corpus": ' + JSON.stringify(d.corpus) + ',\n  "note": ' + JSON.stringify(d.note)
    + ',\n  "runs": [\n' + d.runs.map((r) => '    ' + JSON.stringify(r)).join(',\n') + '\n  ]\n}\n';
}

/**
 * May this corpus be built now? A corpus on development seeds only: yes. KUTE_SPEC: only when the protocol
 * gate passes. Anything else: no.
 * @returns {{kind: 'development'|'protocol', freezeCommit: string|null}}
 * @throws KuteRefusal 'not-the-protocol-corpus', 'fixture-differs', 'not-released'
 */
export function releaseCheck(spec) {
  const seeds = [];
  for (const g of spec.groups) for (const split of KUTE_SPLITS) for (const length of KUTE_LENGTHS) seeds.push(...g.seeds[split][length]);
  if (seeds.every((s) => DEV_SEED.test(s))) return { kind: 'development', freezeCommit: null };
  if (spec !== KUTE_SPEC) throw new KuteRefusal('not-the-protocol-corpus', 'a corpus with a seed outside dd...... must be the corpus of ' + PROTOCOL_ID + ' itself');
  const v = verify(PROTOCOL_ID);
  if (!v.ok) throw new KuteRefusal('not-released', 'the protocol gate does not pass for ' + PROTOCOL_ID + ' (' + v.refusal + '); no run is made on a corpus seed before it does');
  const path = join(ROOT, FIXTURE);
  if (!existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== fixtureText(spec, planOrRefuse(spec))) {
    throw new KuteRefusal('fixture-differs', FIXTURE + ' is not the list of digests of this corpus');
  }
  return { kind: 'protocol', freezeCommit: v.freezeCommit };
}

/**
 * Build a corpus. Returns {kind, freezeCommit, runs, filesDigest}; a run is
 * {group, lawId, split, length, seed, modelId, corpus, symbols, text, topologyDigest}.
 * Also writes <work>/corpus/digests.json: the digest of every corpus file and symbol file (the byte-exact part).
 * @throws KuteRefusal before anything is written when the order rule refuses; 'corpus-check' when a run fails a check
 */
export function buildCorpus(spec, work) {
  const release = releaseCheck(spec);
  const plan = corpusPlan(spec);
  mkdirSync(work, { recursive: true });
  const runs = [];
  for (const u of plan) {
    const r = buildRun(work, u.group + '/' + u.split + '/' + u.length, u);
    if (!boundariesOk(r.symbols)) throw new KuteRefusal('corpus-check', 'run ' + u.seed + ' does not begin and end with its boundary symbols, once each');
    if (r.text.indexOf('scm.label.') >= 0) throw new KuteRefusal('corpus-check', 'run ' + u.seed + ' holds a label in its corpus file');
    runs.push({ group: u.group, lawId: u.lawId, split: u.split, length: u.length, seed: u.seed, modelId: r.modelId, corpus: r.corpus, symbols: r.symbols, text: r.text, topologyDigest: u.manifest.topologyDigest });
  }
  const files = {
    schema: 'scm/kute-corpus-files/0.1',
    corpus: spec.id,
    kind: release.kind,
    runs: runs.map((r) => ({ group: r.group, split: r.split, length: r.length, seed: r.seed, corpus: digestText(r.text), symbols: digestText(r.symbols.map((s) => s + '\n').join('')) })),
  };
  const text = JSON.stringify(files, null, 2) + '\n';
  writeFileSync(join(work, 'corpus', 'digests.json'), text);
  return { kind: release.kind, freezeCommit: release.freezeCommit, runs, files, filesDigest: digestFileText(text) };
}

export function main(argv, say) {
  const usage = () => {
    say('usage: node tools/kute/corpus.mjs digests --check | --write');
    say('       node tools/kute/corpus.mjs build --work <folder> [--dev]');
    return 3;
  };
  try {
    if (argv[0] === 'digests' && argv.length === 2 && (argv[1] === '--check' || argv[1] === '--write')) {
      const path = join(ROOT, FIXTURE);
      if (argv[1] === '--write' && existsSync(path)) throw new KuteRefusal('fixture-exists', FIXTURE + ' exists; the frozen split is written once and never again');
      const text = fixtureText(KUTE_SPEC, planOrRefuse(KUTE_SPEC));
      if (argv[1] === '--write') {
        writeFileSync(path, text);
        say('wrote ' + FIXTURE + '   ' + digestFileText(text));
        return 0;
      }
      const same = existsSync(path) && readFileSync(path, 'utf8').replace(/\r\n/g, '\n') === text;
      say((same ? 'pass  ' : 'FAIL  ') + FIXTURE + ' is the list of digests of the protocol corpus   ' + digestFileText(text));
      return same ? 0 : 1;
    }
    if (argv[0] === 'build') {
      const rest = argv.slice(1);
      const dev = rest.includes('--dev');
      const at = rest.indexOf('--work');
      if (at < 0 || at + 1 >= rest.length || rest.length !== (dev ? 3 : 2)) return usage();
      const built = buildCorpus(dev ? devSpec() : KUTE_SPEC, resolve(rest[at + 1]));
      say((built.kind === 'development' ? 'DEVELOPMENT corpus, not the corpus of the protocol: ' : 'corpus of ' + PROTOCOL_ID + ': ')
        + built.runs.length + ' runs, ' + built.runs.reduce((n, r) => n + r.symbols.length, 0) + ' symbols; files ' + built.filesDigest);
      return 0;
    }
    return usage();
  } catch (err) {
    if (!(err instanceof KuteRefusal)) throw err;
    say('refused  ' + err.message);
    return err.refusal === 'corpus-check' ? 1 : 4;
  }
}

const invoked = process.argv[1] && resolve(process.argv[1]).replace(/\\/g, '/').endsWith('tools/kute/corpus.mjs');
if (invoked) process.exitCode = main(process.argv.slice(2), (line) => console.log(line));
