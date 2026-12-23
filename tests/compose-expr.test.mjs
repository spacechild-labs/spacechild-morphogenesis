// Typed expressions (src/kernel/compose/expr.js): the tree, its canonical form and digest, the pipe text
// form, the closed list of operators, and compilation to a manifest plus inputs. Protocol compose-v0.1.
//
// Seeds: E0 uses none. The continuous pipelines use the development seed dd000001 only. One test OFFERS a
// pipeline on a held-out seed (bb000001) and on a round-two training seed (a2000001) to the compiler and
// holds the refusal: the door refuses before a model is built, so nothing is prepared, stepped or run on
// such a seed here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ERR, LAW } from '../src/kernel/contracts.js';
import { CODE, SCHEMA_ID } from '../src/kernel/codes.js';
import { digestOf } from '../src/kernel/digest.js';
import { OPS } from '../src/kernel/e0/ops.js';
import { runManifest, replayVerify, validateManifest } from '../src/kernel/manifest2.js';
import {
  COMPOSE_CODE, COMPOSE_SCHEMA, INPUT_TYPES, OBSERVABLES,
  validateExpression, expressionDigest, parseText, toText, approveDecoded, compileSeq, compile,
} from '../src/kernel/compose/expr.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const X = COMPOSE_SCHEMA.EXPRESSION;
const codeOf = (fn) => { try { fn(); } catch (err) { return err.code || String(err); } return 'no error'; };
const seq = (...items) => ({ schema: X, op: 'seq', items });
const bits = (b, extra) => Object.assign({ op: 'input', type: 'bit[7]', bits: b }, extra || {});
const F = { op: 'fold', line: 0, target: 3 }; // T(1,2;3)
const G = { op: 'fold', line: 5, target: 7 }; // T(3,4;7)
const real = (extra) => Object.assign({ op: 'input', type: 'real[7]', seed: 'dd000001', dt: 0.01 }, extra || {});

test('expr: the codes and schema ids of composition clash with no older name', () => {
  const old = new Set(Object.values(ERR));
  for (const [name, code] of Object.entries(COMPOSE_CODE)) {
    assert.match(code, /^E_[A-Z_]+$/);
    assert.ok(!old.has(code), code + ' is already a code of contracts.js');
    // once the integrator has written the name into codes.js, the two must be the same text
    if (Object.prototype.hasOwnProperty.call(CODE, name)) assert.equal(CODE[name], code, name);
    else assert.ok(!Object.values(CODE).includes(code), code + ' is in codes.js under another name');
  }
  assert.equal(new Set(Object.values(COMPOSE_CODE)).size, Object.keys(COMPOSE_CODE).length);
  for (const [name, id] of Object.entries(COMPOSE_SCHEMA)) {
    assert.match(id, /^scm\/[a-z-]+\/0\.1$/);
    if (Object.prototype.hasOwnProperty.call(SCHEMA_ID, name)) assert.equal(SCHEMA_ID[name], id, name);
  }
  assert.deepEqual(Object.keys(INPUT_TYPES), ['bit[7]', 'real[7]', 'phase[7]']);
  assert.deepEqual(Object.values(INPUT_TYPES), [LAW.E0, LAW.E1, LAW.E2]);
});

test('expr: the canonical form is frozen, drops nothing, and gives one digest for one meaning', () => {
  const e = validateExpression(seq(bits('1101000'), F, G, { op: 'observe', what: ['witness', 'state'] }));
  assert.ok(Object.isFrozen(e) && Object.isFrozen(e.items) && Object.isFrozen(e.items[1]));
  assert.deepEqual(JSON.parse(JSON.stringify(e)), {
    schema: X, op: 'seq',
    items: [{ op: 'input', type: 'bit[7]', bits: '1101000' }, F, G, { op: 'observe', what: ['state', 'witness'] }],
  });
  assert.deepEqual(validateExpression(e), e, 'validating the canonical form gives it back');
  assert.equal(expressionDigest(e), digestOf(e));
  // key order and the order of observe names do not matter; the order of operators does
  const shuffled = { items: [{ bits: '1101000', type: 'bit[7]', op: 'input' }, { target: 3, line: 0, op: 'fold' }, G, { what: ['state', 'witness'], op: 'observe' }], op: 'seq', schema: X };
  assert.equal(expressionDigest(shuffled), expressionDigest(e));
  assert.notEqual(expressionDigest(seq(bits('1101000'), G, F)), expressionDigest(seq(bits('1101000'), F, G)));
  // a par is the same in either order of listing; a couple is not (the order names the instances)
  const p1 = seq(bits('1101000'), F);
  const p2 = seq(bits('0000111'), G);
  const strip = (s) => ({ op: 'seq', items: s.items });
  const par = (a, b) => ({ schema: X, op: 'par', items: [strip(a), strip(b)] });
  assert.equal(expressionDigest(par(p1, p2)), expressionDigest(par(p2, p1)));
  const couple = (a, b) => ({ schema: X, op: 'couple', items: [strip(a), strip(b)], couplings: [] });
  assert.notEqual(expressionDigest(couple(p1, p2)), expressionDigest(couple(p2, p1)));
});

test('expr: the 21 folds are the leaves fold(L, target), and each compiles to its operation', () => {
  let n = 0;
  for (let line = 0; line < 7; line++) {
    for (let target = 1; target <= 7; target++) {
      const op = OPS.find((o) => o.line === line && o.target === target);
      if (!op) {
        assert.equal(codeOf(() => validateExpression(seq(bits('1101000'), { op: 'fold', line, target }))), 'E_EXPR_OPERATOR', 'L' + line + ' target ' + target);
        continue;
      }
      const { inputs, manifest } = compileSeq(seq(bits('1111111'), { op: 'fold', line, target }));
      assert.deepEqual(inputs.events, [{ tick: 0, kind: 'fold', a: op.a, b: op.b, c: op.target }]);
      assert.equal(manifest.maxTicks, 1);
      n += 1;
    }
  }
  assert.equal(n, 21);
});

test('expr: a pipeline compiles to a manifest plus inputs that run and replay through the existing engine', () => {
  const { manifest, inputs, observe } = compileSeq(seq(bits('1101000'), F, G, { op: 'observe', what: ['state'] }));
  assert.deepEqual(observe, ['state']);
  assert.equal(manifest.lawId, LAW.E0);
  assert.equal(manifest.protocolDigest, null);
  assert.equal(manifest.maxTicks, 2, 'observe takes no tick');
  assert.match(manifest.modelId, /^expr-[0-9a-f]{12}$/);
  const result = runManifest(manifest, inputs);
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.trace.map((r) => r.state.bits), ['1101000', '1111000', '1111001']);
  assert.equal(replayVerify(manifest, inputs, result.digests).ok, true);
  // the same manifest as the hand-written preset, but for the name and the protocol digest
  const preset = JSON.parse(readFileSync(join(ROOT, 'experiments', 'manifests', 'fano-f-then-g.json'), 'utf8'));
  for (const k of Object.keys(preset)) if (k !== 'modelId' && k !== 'protocolDigest') assert.deepEqual(manifest[k], preset[k], k);
  // ticks beyond the operators are idle ticks; fewer are refused
  assert.equal(compileSeq(seq(bits('1101000', { ticks: 5 }), F)).manifest.maxTicks, 5);
  assert.equal(codeOf(() => validateExpression(seq(bits('1101000', { ticks: 1 }), F, G))), 'E_EXPR');
  // a continuous pipeline: drive and perturb on a development seed
  const c = compileSeq(seq(real({ ticks: 6, parameters: { gamma: 0.3 } }), { op: 'drive', site: 1, value: 0.5 }, { op: 'perturb', site: 2, delta: -0.25 }));
  assert.equal(c.manifest.lawId, LAW.E1);
  assert.equal(c.manifest.seed, 'dd000001');
  assert.deepEqual(c.inputs.events, [{ tick: 0, kind: 'drive', site: 1, value: 0.5 }, { tick: 1, kind: 'perturb', site: 2, delta: -0.25 }]);
  const run = runManifest(c.manifest, c.inputs);
  assert.equal(run.status, 'complete');
  assert.equal(run.ticks, 6);
});

test('expr: the pipe text form reads and writes the same pipeline', () => {
  const text = 'input bit[7] 1101000\n  |> fold(L0, target=3)\n  |> fold(L5, target=7)\n  |> observe(state, witness)\n';
  const e = parseText(text);
  assert.deepEqual(e, validateExpression(seq(bits('1101000'), F, G, { op: 'observe', what: ['state', 'witness'] })));
  assert.equal(toText(e), text);
  // white space is free
  assert.deepEqual(parseText('input   bit[7]  1101000|>fold( L0 ,target=3 )\n\n|>  fold(L5,target=7)|>observe(witness,state)'), e);
  const r = parseText('input real[7] seed=dd000001 dt=0.01 ticks=5 gamma=0.25 weightMode=all-plus |> drive(site=1, value=0.5) |> perturb(site=2, delta=-1e-3)');
  assert.deepEqual(r.items[0], { op: 'input', type: 'real[7]', seed: 'dd000001', dt: 0.01, parameters: { gamma: 0.25, weightMode: 'all-plus' }, ticks: 5 });
  assert.deepEqual(parseText(toText(r)), r);
  const ph = parseText('input phase[7] seed=dd000001 dt=0.01 mirror=true |> perturb(site=7, delta=0.5)');
  assert.equal(ph.items[0].parameters.mirror, true);
  assert.deepEqual(parseText(toText(ph)), ph);
  assert.equal(codeOf(() => toText({ schema: X, op: 'par', items: [{ op: 'seq', items: [bits('1101000')] }] })), 'E_EXPR', 'only a pipeline has a text form');
  for (const [bad, code] of [
    ['fold(L0, target=3)', 'E_EXPR'],
    ['input bit[7]', 'E_EXPR'],
    ['input bit[7] 1101000 seed=dd000001', 'E_EXPR'],
    ['input bit[7] 1101000 |> fold(L0; target=3)', 'E_EXPR'],
    ['input bit[7] 1101000 |> fold(L0, target=3) |> ', 'E_EXPR'],
    ['input bit[7] 1101000 |> observe(state) |> fold(L0, target=3)', 'E_EXPR'],
    ['input bit[7] 1101000 |> observe(labels)', 'E_EXPR'],
    ['input real[7] seed=dd000001 dt=0.01 gamma=high |> drive(site=1, value=0.5)', 'E_EXPR'],
    ['input real[7] seed=dd000001 dt=0.01 nosuch=1', 'E_EXPR'],
    ['input real[7] seed=dd000001 dt=0x10', 'E_EXPR'],
    ['input bit[7] 1101000 |> fold(L0, target=4)', 'E_EXPR_OPERATOR'],
    ['input bit[7] 1101000 |> rotate(L0)', 'E_EXPR_OPERATOR'],
    ['input bit[7] 1101000 |> eval(1)', 'E_EXPR_OPERATOR'],
    ['input trit[7] 1101000', 'E_EXPR_TYPE'],
    ['input bit[7] 1101000 |> drive(site=1, value=0.5)', 'E_EXPR_TYPE'],
    ['input real[7] seed=dd000001 dt=0.01 |> fold(L0, target=3)', 'E_EXPR_TYPE'],
  ]) assert.equal(codeOf(() => parseText(bad)), code, bad);
});

test('expr: every refusal of an expression has its code (protocol compose-v0.1, the first three rows)', () => {
  const cases = [
    // E_EXPR: malformed
    ['not an object', 'E_EXPR', 7],
    ['no schema', 'E_EXPR', { op: 'seq', items: [bits('1101000')] }],
    ['no input first', 'E_EXPR', seq(F, G)],
    ['two inputs', 'E_EXPR', seq(bits('1101000'), bits('1101000'))],
    ['observe not last', 'E_EXPR', seq(bits('1101000'), { op: 'observe', what: ['state'] }, F)],
    ['observe of nothing', 'E_EXPR', seq(bits('1101000'), { op: 'observe', what: [] })],
    ['unknown field on a leaf', 'E_EXPR', seq(bits('1101000'), Object.assign({ code: 'x' }, F))],
    ['unknown field on the root', 'E_EXPR', Object.assign(seq(bits('1101000')), { then: 'more' })],
    ['a node inside a pipeline', 'E_EXPR', seq(bits('1101000'), { op: 'seq', items: [F] })],
    ['a par of leaves', 'E_EXPR', { schema: X, op: 'par', items: [F] }],
    ['a couple without couplings', 'E_EXPR', { schema: X, op: 'couple', items: [{ op: 'seq', items: [bits('1101000')] }] }],
    ['bad bits', 'E_EXPR', seq(bits('110100'))],
    ['a fold line that is not a whole number', 'E_EXPR', seq(bits('1101000'), { op: 'fold', line: 0.5, target: 3 })],
    ['a leaf as the root', 'E_EXPR', Object.assign({ schema: X }, F)],
    ['bad seed', 'E_EXPR', seq(real({ seed: 'DD000001' }))],
    // E_EXPR_OPERATOR: not on the list
    ['unknown operator', 'E_EXPR_OPERATOR', seq(bits('1101000'), { op: 'rotate', line: 0 })],
    ['unknown root', 'E_EXPR_OPERATOR', { schema: X, op: 'loop', items: [] }],
    ['a fold that is not one of the 21', 'E_EXPR_OPERATOR', seq(bits('1101000'), { op: 'fold', line: 0, target: 4 })],
    ['a fold on line 7', 'E_EXPR_OPERATOR', seq(bits('1101000'), { op: 'fold', line: 7, target: 1 })],
    // E_EXPR_TYPE
    ['unknown input type', 'E_EXPR_TYPE', seq({ op: 'input', type: 'bit[8]', bits: '11010000' })],
    ['drive on bits', 'E_EXPR_TYPE', seq(bits('1101000'), { op: 'drive', site: 1, value: 0.5 })],
    ['fold on reals', 'E_EXPR_TYPE', seq(real(), F)],
  ];
  for (const [name, code, value] of cases) {
    assert.equal(codeOf(() => validateExpression(value)), code, name);
    assert.equal(codeOf(() => compile(value)), code, name + ' (compile)');
  }
  // what the expression cannot know is refused by the door when it compiles: nothing is run
  assert.equal(codeOf(() => compileSeq(seq(real(), { op: 'drive', site: 9, value: 0.5 }))), 'E_INPUT');
  assert.equal(codeOf(() => compileSeq(seq(real(), { op: 'drive', site: 1, value: 50 }))), 'E_INPUT');
  assert.equal(codeOf(() => compileSeq(seq(real({ dt: 5 })))), 'E_PARAM');
  assert.equal(codeOf(() => compileSeq(seq(real({ parameters: { nosuch: 1 } })))), 'E_PARAM');
  assert.equal(codeOf(() => validateExpression(seq(real({ dt: Infinity })))), 'E_CANON');
});

test('expr: a reserved seed is refused when a pipeline compiles, before a model is built', () => {
  // The manifests are only offered; the door refuses them. Nothing is prepared or stepped on these seeds.
  assert.equal(codeOf(() => compileSeq(seq(real({ seed: 'bb000001' })))), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => compileSeq(seq({ op: 'input', type: 'phase[7]', seed: 'bb000001', dt: 0.01 }))), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => compileSeq(seq(real({ seed: 'a2000001' })))), 'E_SEED_NOT_RELEASED');
  assert.equal(codeOf(() => compile({ schema: X, op: 'par', items: [{ op: 'seq', items: [real()] }, { op: 'seq', items: [real({ seed: 'bb000002' })] }] })), 'E_HELD_OUT_SEED');
});

test('expr: a decoded symbol sequence is data; it is approved only when it parses as a pipeline, and nothing is run', () => {
  const ok = approveDecoded(['input', 'bit[7]', '1101000', '|>', 'fold(L0,', 'target=3)', '|>', 'observe(state)']);
  assert.equal(ok.approved, true);
  assert.deepEqual(ok.expression, validateExpression(seq(bits('1101000'), F, { op: 'observe', what: ['state'] })));
  for (const [symbols, code] of [
    [['scm.fano.e0.transition.set.s3', 'scm.fano.e0.transition.none'], 'E_EXPR'],
    [['input bit[7] 1101000', '|> system("rm")'], 'E_EXPR_OPERATOR'],
    [['input bit[7] 1101000 |> fold(L0, target=3); process.exit(1)'], 'E_EXPR'],
    [['input bit[7] 1101000 |> constructor(x)'], 'E_EXPR_OPERATOR'],
    [['input bit[7] 1101000 |> __proto__(x)'], 'E_EXPR'],
    [['input', 'bit[7]', '1101000', '|>', 'drive(site=1,value=1)'], 'E_EXPR_TYPE'],
    [[], 'E_EXPR'],
    [[1, 2], 'E_EXPR'],
    ['input bit[7] 1101000', 'E_EXPR'],
  ]) {
    const a = approveDecoded(symbols);
    assert.equal(a.approved, false, JSON.stringify(symbols));
    assert.equal(a.code, code, JSON.stringify(symbols));
    assert.equal(a.expression, undefined);
  }
  // the source holds no way to turn text into code
  for (const f of ['expr.js', 'ports.js', 'check.js', 'estimate.js', 'system.js']) {
    const src = readFileSync(join(ROOT, 'src', 'kernel', 'compose', f), 'utf8');
    assert.doesNotMatch(src, /\beval\s*\(|new\s+Function\b|\bFunction\s*\(|\bimport\s*\(|setTimeout|setInterval|\brequire\s*\(/, f);
    assert.doesNotMatch(src, /from 'node:|\bprocess\.|\bfetch\s*\(|XMLHttpRequest|WebSocket/, f + ' reaches for nothing outside the kernel');
  }
});

test('expr: compile gives a system document, one instance per pipeline, and the observe lists', () => {
  const one = compile(seq(bits('1101000'), F, { op: 'observe', what: ['state'] }));
  assert.equal(one.system.schema, COMPOSE_SCHEMA.SYSTEM);
  assert.deepEqual(one.system.instances.map((i) => i.id), ['a']);
  assert.deepEqual(one.system.couplings, []);
  assert.deepEqual(one.observe, { a: ['state'] });
  assert.equal(validateManifest(one.system.instances[0].manifest, one.system.instances[0].inputs).manifest.maxTicks, 1);
  const two = compile({ schema: X, op: 'par', items: [{ op: 'seq', items: [bits('1101000'), F] }, { op: 'seq', items: [bits('0000111'), G] }] });
  assert.deepEqual(two.system.instances.map((i) => i.id), ['a', 'b']);
  assert.match(two.system.systemId, /^expr-[0-9a-f]{12}$/);
  assert.deepEqual(two.system.instances.map((i) => i.manifest.modelId), [two.system.systemId + '-a', two.system.systemId + '-b']);
  assert.deepEqual(OBSERVABLES, ['state', 'witness']);
});
