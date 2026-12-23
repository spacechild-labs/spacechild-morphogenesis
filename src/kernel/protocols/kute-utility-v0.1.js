// Protocol kute-utility-v0.1 as an entry of the protocol registry (./index.js), and its corpus as data.
//
// Standing 'pre-registered': the text was written before any run on a corpus seed.
//
// It covers corpora and byte counts, not a law, so `laws` is empty: a manifest of E0, E1 or E2 is never
// "under" this protocol, and the protocols of those laws are unchanged. The corpus is made of runs of those
// three laws all the same, so the entry names them under `reserves`: the door (../manifest2.js) reads that
// list for seed refusal ONLY and refuses every corpus seed for those laws (fit and select as training seeds,
// evaluation as held-out seeds) until the grants of this protocol are in ./grants.js. tools/kute/corpus.mjs
// asks the protocol gate as well before it builds anything on these seeds.
//
// The digest is digestFileText of the file (line ends made LF); tests/kute-corpus.test.mjs fails when the
// file and this constant disagree. This file imports nothing.

const NONE = Object.freeze([]);
const deep = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.values(o).forEach(deep); Object.freeze(o); }
  return o;
};

/** Vocabulary sizes of section 5. */
export const KUTE_VOCAB_SIZES = Object.freeze([64, 128, 256, 512]);
/** SHA-256 of the one executable this protocol measures (section 7), and the line it prints. */
export const KUTE_SHA256 = '2768d52b692e0e17fe58b5d9766f60f43cf5a700d061553ac76fc0ff6eaa2853';
export const KUTE_VERSION_LINE = 'kute 0.10.0';
/** Digest (text with LF line ends) of experiments/fixtures/kute-corpus-digests.json, the frozen split (section 2). */
export const KUTE_FIXTURE_DIGEST = 'sha256:b7c1de4c96a6941c5587e649eba606d27d0f582038c9c7af2c4d2336fccdf111';
/** A kick every this many ticks (section 2). */
export const KUTE_KICK_EVERY = 50;
export const KUTE_KICK_DELTAS = Object.freeze([-1, -0.5, 0.5, 1]);

export const KUTE_SPLITS = Object.freeze(['fit', 'select', 'evaluation']);
export const KUTE_LENGTHS = Object.freeze(['short', 'long']);
const SPLIT_LETTER = Object.freeze({ fit: 'a', select: 'b', evaluation: 'e' });
const COUNTS = Object.freeze({ fit: [16, 8], select: [8, 4], evaluation: [16, 16] });

/** The seeds of one group digit, split and length: c8, digit, split letter, length digit, three hex digits from 001. */
function family(digit, split, lengthIndex) {
  const out = [];
  for (let i = 1; i <= COUNTS[split][lengthIndex]; i++) out.push('c8' + digit + SPLIT_LETTER[split] + lengthIndex + i.toString(16).padStart(3, '0'));
  return out;
}

function group(id, digit, lawId, recipe, dt, parameters, short, long) {
  const seeds = {};
  for (const split of KUTE_SPLITS) seeds[split] = { short: family(digit, split, 0), long: family(digit, split, 1) };
  return { id, lawId, recipe, dt, parameters, ticks: { short, long }, seeds };
}

/**
 * The corpus: {id, groups: [{id, lawId, recipe: 'walk'|'kick', dt: number|null, parameters, ticks: {short, long},
 * seeds: {fit|select|evaluation: {short: string[], long: string[]}}}]}. tools/kute/corpus.mjs turns it into runs.
 */
export const KUTE_SPEC = deep({
  id: 'kute-utility-v0.1',
  groups: [
    group('e0-walk', '0', 'scm.e0.fano-fold', 'walk', null, { pairTopology: 'none', tripleTopology: 'fano' }, 24, 4000),
    group('e1-kick', '1', 'scm.e1.dissipative', 'kick', 0.01, { pairTopology: 'k7', beta: 0.1, tripleTopology: 'fano', gamma: 0.3 }, 400, 4000),
    group('e2-kick', '2', 'scm.e2.phase', 'kick', 0.02,
      { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3, deltaMode: 'uniform', delta: 0.7853981633974483 }, 400, 4000),
  ],
});

function seedsOf(splits) {
  const out = [];
  for (const g of KUTE_SPEC.groups) for (const split of splits) for (const length of KUTE_LENGTHS) out.push(...g.seeds[split][length]);
  return Object.freeze(out);
}

export const KUTE_UTILITY_V01 = Object.freeze({
  id: 'kute-utility-v0.1',
  file: 'experiments/protocols/kute-utility-v0.1.md',
  digest: 'sha256:ca998ce971acdf9272e1a5bc9a6d69d4c002ff0464eb92001fe5a95f38c91737',
  standing: 'pre-registered',
  round: null,
  hasPlan: false,
  laws: NONE,
  /** The laws the corpus runs. Read by the door for seed refusal only; it makes no manifest "under" this protocol. */
  reserves: deep(KUTE_SPEC.groups.map((g) => ({ id: g.lawId }))),
  /** train = the fit and select seeds; heldOut = the evaluation seeds. No control topology, nothing spent. */
  seeds: Object.freeze({ train: seedsOf(['fit', 'select']), heldOut: seedsOf(['evaluation']), control: NONE, spent: NONE }),
  freezeFile: null,
  /** No manifest is a planned run of this protocol in the registry's sense: a corpus run carries no protocol digest. */
  planned() {
    return { planned: false, reason: 'the protocol covers corpora and byte counts, not a manifest', split: null };
  },
  /** No blocks: the corpus is KUTE_SPEC above, not a grid of a law. */
  blocks() {
    return NONE;
  },
});
