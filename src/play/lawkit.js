// The few lines a play law does not have to write. playLaw(spec) turns a small description into a whole
// Law v2 (src/kernel/lawkit/shape.js), so a play law is one short file: a shape, a start and a step.
//
// Every play law made here: holds one whole number per site (0 .. spec.max), counts whole ticks, takes no
// input, has no measure and no control, is drawn with the glyph "plain" on its own layout, and lives under
// the id scm.play.<name>. Its observer says nothing: play observes by eye.
//
//   spec = { name, title, summary, max, paramSpec,
//            shape(params) -> {sites: {id, x, y}[], edges: [a, b][], ...}   plain data; any more fields are the law's own
//            start(params, rng, shape) -> number[]                          one whole number per site, from the seed
//            step(model, cells, tick) -> number[] }                         a NEW list; model = {params, shape, start, layout}
// Every parameter of a play law is a whole number.

import { ScmError } from '../kernel/errors.js';
import { ERR } from '../kernel/contracts.js';
import { digestOf } from '../kernel/digest.js';
import { deepFreeze, readParams, isWhole } from '../kernel/lawkit/params.js';
import { createRng, hexToSeed } from '../prng.js';
import { dsin, dcos, TAU } from '../detmath.js';
import { PLAY_LABEL } from './seeds.js';

const NONE = Object.freeze([]);

export function playLaw(spec) {
  const id = 'scm.play.' + spec.name;
  const schema = 'scm/state/play-' + spec.name + '/0.1';

  function check(cells) {
    if (!Array.isArray(cells) || cells.length === 0 || !cells.every((v) => isWhole(v) && v >= 0 && v <= spec.max)) {
      throw new ScmError(ERR.STATE_RANGE, 'a state of ' + id + ' is a list of whole numbers 0 to ' + spec.max);
    }
    return cells;
  }
  function shapeOf(parameters) {
    const params = readParams(parameters, spec.paramSpec);
    for (const k of Object.keys(params)) if (!isWhole(params[k])) throw new ScmError(ERR.PARAM, k + ' must be a whole number', { key: k });
    return { params, shape: spec.shape(params) };
  }
  const serialize = (cells) => ({ schema, cells: check(cells).slice() });
  const parse = (value) => check(value && Array.isArray(value.cells) ? value.cells.slice() : null);
  const digest = (cells) => digestOf(serialize(cells));
  const siteValues = (cells) => check(cells).slice();
  const siteDiff = (a, b) => a.map((v, i) => v - b[i]);
  const distance = (a, b) => a.reduce((n, v, i) => n + (v === b[i] ? 0 : 1), 0);

  return Object.freeze({
    id,
    version: '0.1.0',
    numericMode: 'bit-exact',
    stateKind: 'play-' + spec.name,
    featureSchema: 'scm/features/play/0.1',
    title: spec.title,
    summary: spec.summary,
    paramSpec: deepFreeze(spec.paramSpec),
    measures: NONE,
    inputKinds: NONE,
    idleLabel: null,
    prepare(manifest) {
      const { params, shape } = shapeOf(manifest.parameters);
      const start = check(spec.start(params, createRng(hexToSeed(manifest.seed)), shape));
      if (start.length !== shape.sites.length) throw new ScmError(ERR.STATE_RANGE, id + ': the start has ' + start.length + ' values for ' + shape.sites.length + ' sites');
      const layout = {
        projectionId: 'scm/projection/play-' + spec.name + '/0.1',
        viewBox: [0, 0, 1000, 1000],
        sites: shape.sites,
        edges: shape.edges.map((e, i) => ({ id: 'e' + (i + 1), sites: e })),
        loss: ['Play: ' + PLAY_LABEL + '.'],
        scaffold: {
          summary: 'Play (' + PLAY_LABEL + '): ' + shape.sites.length + ' sites, ' + shape.edges.length + ' edges.',
          encoding: 'The strokes are the ' + shape.edges.length + ' edges of the layout; each joins two sites.',
          loss: 'The strokes show which sites are neighbours and nothing of the rule.',
        },
      };
      return deepFreeze({ params, shape, start, layout });
    },
    validateInput() { throw new ScmError(ERR.INPUT, id + ' takes no input'); },
    init(model) { return model.start.slice(); },
    step(model, cells, events, tick) { return { state: check(spec.step(model, cells, tick)), numericEvents: [], fatal: null }; },
    serializeState: serialize,
    parseState: parse,
    stateDigest: digest,
    siteValues,
    distance,
    siteDiff,
    labelInput() { return 'scm.label.play.none'; },
    createObserver() {
      return {
        observe() { return { descriptors: {}, quality: 'valid', symbols: [] }; },
        finish() { return { metrics: {}, validity: {}, symbols: [] }; },
      };
    },
    time: Object.freeze({ kind: 'ticks' }),
    state: Object.freeze({
      kind: 'play-' + spec.name, schema, unit: '1', exact: true, wrapped: false,
      size: (model) => model.shape.sites.length, vector: () => null, serialize, parse, digest, siteValues, distance, siteDiff,
    }),
    glyph: 'plain',
    layout(model) { return model.layout; },
    topology(parameters) {
      const { shape } = shapeOf(parameters);
      return deepFreeze({ digest: digestOf({ schema: 'scm/play/topology/0.1', law: id, sites: shape.sites.length, edges: shape.edges }), edges: shape.edges });
    },
    ports: Object.freeze({ in: NONE, out: NONE }),
    symbols: Object.freeze({ prefix: id + '.' }),
    controls: NONE,
  });
}

/** n points on a circle round the middle, going clockwise from the top; ids from firstId. `turn` shifts them all by that part of one place. Whole-number positions. */
export function circle(n, radius, firstId, turn) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (TAU * (i + (turn || 0))) / n;
    out.push({ id: firstId + i, x: Math.round(500 + radius * dsin(a)), y: Math.round(490 - radius * dcos(a)) });
  }
  return out;
}
