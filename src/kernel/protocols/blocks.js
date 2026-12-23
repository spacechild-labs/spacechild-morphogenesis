// A run plan written as data: blocks. One block is one law, one step, one length, a list of seeds and a
// set of parameter combinations. This file expands a block into manifests and answers "is this manifest on
// the plan" for any list of blocks. It knows no law and no protocol, imports nothing, and runs nothing:
// a manifest is made by the maker the caller hands in.
//
// Block = {
//   id: string,                 e.g. 'e1-e2-v0.2/e1a/train'
//   slug: string,               [a-z0-9-]+, the start of the modelId of an expanded manifest
//   part: string,               the words for a planned run of this block, e.g. 'part A of E1'
//   split: string|null,         'train', 'held-out' or null
//   protocolDigest: string,
//   lawId: string, lawVersion: string,
//   dt: number|null, maxTicks: number,
//   seeds: string[],
//   factors: Alternative[][],   the combinations are built factor by factor, in order
//   open?: {name: string, type: string, values: any[]}[]
// }
// Alternative = {when?: {[parameter]: any[]}, set: {[parameter]: any}}
//   An alternative extends a partial combination when every parameter its "when" names already has one of
//   the listed values. A combination is complete after the last factor; one that no alternative of a factor
//   extends is dropped.
// An "open" parameter is on the plan with any value of the given type (the plan does not list its values in
// a way that a membership test could use); "values" are the ones an expansion writes.

/** Text key of a parameter set: keys sorted, values as JSON. A key whose value is undefined is not there. */
function keyOf(parameters) {
  const names = Object.keys(parameters).filter((k) => parameters[k] !== undefined).sort();
  return JSON.stringify(names.map((k) => [k, parameters[k]]));
}

function matches(when, partial) {
  if (!when) return true;
  for (const name of Object.keys(when)) {
    if (!Object.prototype.hasOwnProperty.call(partial, name)) return false;
    if (when[name].indexOf(partial[name]) < 0) return false;
  }
  return true;
}

/** Every complete parameter combination of a block, without its open parameters. Order: factor order. */
export function blockCombinations(block) {
  let partials = [{}];
  for (const factor of block.factors) {
    const next = [];
    for (const partial of partials) {
      for (const alt of factor) {
        if (matches(alt.when, partial)) next.push(Object.assign({}, partial, alt.set));
      }
    }
    partials = next;
  }
  return partials;
}

const KEYS = new WeakMap(); // block -> Set of keyOf(combination)

function keysOf(block) {
  let keys = KEYS.get(block);
  if (!keys) {
    keys = new Set(blockCombinations(block).map(keyOf));
    KEYS.set(block, keys);
  }
  return keys;
}

function openValues(block) {
  // Every choice of values for the open parameters: [{name: value, ...}, ...]. One empty choice when none is open.
  let choices = [{}];
  for (const o of block.open || []) {
    const next = [];
    for (const c of choices) for (const v of o.values) next.push(Object.assign({}, c, { [o.name]: v }));
    choices = next;
  }
  return choices;
}

/** How many manifests expandBlock makes for this block. */
export function blockSize(block) {
  return blockCombinations(block).length * openValues(block).length * block.seeds.length;
}

/**
 * The manifests of one block. Order: parameter combination, then open values, then seed.
 * Nothing is validated and nothing is run here: `makeManifestFn` gets
 * {modelId, lawId, lawVersion, seed, dt, maxTicks, parameters, protocolDigest} and returns what the caller
 * wants to have (a manifest, or anything else). It is handed in so that this file imports no maker.
 * @returns {Array} what the maker returned, one entry per planned run
 */
export function expandBlock(block, makeManifestFn) {
  if (typeof makeManifestFn !== 'function') throw new TypeError('expandBlock needs a maker function');
  const out = [];
  const combos = blockCombinations(block);
  const opens = openValues(block);
  let n = 0;
  for (const combo of combos) {
    for (const open of opens) {
      n += 1;
      for (const seed of block.seeds) {
        out.push(makeManifestFn({
          modelId: block.slug + '-' + n + '-' + seed,
          lawId: block.lawId,
          lawVersion: block.lawVersion,
          seed,
          dt: block.dt,
          maxTicks: block.maxTicks,
          parameters: Object.assign({}, combo, open),
          protocolDigest: block.protocolDigest,
        }));
      }
    }
  }
  return out;
}

// How far a manifest got in a block before it fell off; the furthest one is the reason that is reported.
const STAGES = ['digest', 'law', 'seed', 'inputs', 'ticks', 'dt', 'parameters'];

function whyNot(block, manifest, emptyInputDigest) {
  if (manifest.protocolDigest !== block.protocolDigest) return { stage: 0, reason: 'it does not carry the protocol digest of the plan' };
  if (manifest.lawId !== block.lawId) return { stage: 1, reason: 'the plan has no runs of law ' + String(manifest.lawId) };
  if (block.seeds.indexOf(manifest.seed) < 0) return { stage: 2, reason: 'seed ' + String(manifest.seed) + ' is not a seed of the plan for this law' };
  if (emptyInputDigest && manifest.inputDigest !== emptyInputDigest) return { stage: 3, reason: 'it has input events; planned runs have none' };
  if (manifest.maxTicks !== block.maxTicks) return { stage: 4, reason: 'planned runs of this law have ' + block.maxTicks + ' ticks' };
  if (manifest.dt !== block.dt) return { stage: 5, reason: 'planned runs of this law use dt ' + block.dt };
  const given = manifest.parameters && typeof manifest.parameters === 'object' ? manifest.parameters : {};
  const closed = {};
  for (const k of Object.keys(given)) closed[k] = given[k];
  for (const o of block.open || []) {
    if (typeof closed[o.name] !== o.type) return { stage: 6, reason: 'its parameters are not a planned combination' };
    delete closed[o.name];
  }
  if (!keysOf(block).has(keyOf(closed))) return { stage: 6, reason: 'its parameters are not a planned combination' };
  return null;
}

/**
 * Is this manifest one of the runs the blocks plan? Pure: it reads the blocks and the manifest.
 * It says "on the plan" and nothing more: not that the run was made, nor when, nor by which tool.
 * The law version of a block is not compared (the hand-written plan check of E1 and E2 does not compare it
 * either, and the two are tested to agree).
 * @param {object[]} blocks
 * @param {object} manifest
 * @param {{emptyInputDigest?: string}} [opts] when given, a manifest with another input digest is off the plan
 * @returns {{planned: boolean, reason: string, blockId: string|null, split: string|null}}
 */
export function inPlan(blocks, manifest, opts) {
  const emptyInputDigest = opts && opts.emptyInputDigest ? opts.emptyInputDigest : null;
  if (!manifest || typeof manifest !== 'object') return { planned: false, reason: 'no manifest', blockId: null, split: null };
  let best = null;
  for (const block of blocks) {
    const miss = whyNot(block, manifest, emptyInputDigest);
    if (!miss) {
      const reason = block.split === 'held-out' ? block.part + ', held-out pass' : block.part;
      return { planned: true, reason, blockId: block.id, split: block.split === undefined ? null : block.split };
    }
    if (!best || miss.stage > best.stage) best = miss;
  }
  if (!best) return { planned: false, reason: 'the plan is empty', blockId: null, split: null };
  return { planned: false, reason: best.reason + ' (fell off at: ' + STAGES[best.stage] + ')', blockId: null, split: null };
}
