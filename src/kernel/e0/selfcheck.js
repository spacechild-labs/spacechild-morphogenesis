// E0 self-check that needs no file: it runs in the studio as well as in node.
// It is NOT the independent check (that is the Python oracle and its fixture files);
// it shows that the code a reader is running right now still has the designed properties.
// Contract: docs/CONTRACTS.md, section 4.2.

import { fanoTopology, validateFano } from '../topology.js';
import { stateFromOnes, onesOf, fold } from './fold.js';
import { OPS, applyOp, opIndexOf } from './ops.js';
import { automorphisms, relabelState, relabelOp } from './automorphisms.js';

/**
 * @returns {{ok: boolean, checks: {name: string, pass: boolean, detail: string}[]}}
 */
export function selfCheckE0() {
  const checks = [];
  function add(name, fn) {
    try {
      const r = fn();
      checks.push({ name, pass: r.pass === true, detail: r.detail });
    } catch (err) {
      checks.push({ name, pass: false, detail: 'threw: ' + (err && err.message ? err.message : String(err)) });
    }
  }

  const topo = validateFano(fanoTopology());
  for (const c of topo.checks) checks.push({ name: 'topology-' + c.name, pass: c.pass, detail: c.detail });

  add('twenty-one-operations', () => {
    const ids = new Set(OPS.map((o) => o.id));
    const perTarget = [0, 0, 0, 0, 0, 0, 0, 0];
    for (const o of OPS) perTarget[o.target] += 1;
    const pass = OPS.length === 21 && ids.size === 21 && perTarget.slice(1).every((n) => n === 3);
    return { pass, detail: OPS.length + ' operations, ' + ids.size + ' distinct, each site the target of 3' };
  });

  add('every-operation-undoes-itself', () => {
    let tried = 0;
    let bad = 0;
    let changed = 0;
    for (let s = 0; s < 128; s++) {
      for (let k = 0; k < 21; k++) {
        const once = applyOp(s, k);
        if (once !== s) changed += 1;
        if (applyOp(once, k) !== s) bad += 1;
        tried += 1;
      }
    }
    return { pass: tried === 2688 && bad === 0, detail: tried + ' state-operation pairs applied twice, ' + bad + ' failed to restore; ' + changed + ' single applications change the state' };
  });

  add('each-operation-is-a-bijection', () => {
    let bad = 0;
    for (let k = 0; k < 21; k++) {
      const seen = new Set();
      for (let s = 0; s < 128; s++) seen.add(applyOp(s, k));
      if (seen.size !== 128) bad += 1;
    }
    return { pass: bad === 0, detail: (21 - bad) + ' of 21 operations map the 128 states onto the 128 states' };
  });

  add('golden-order-case', () => {
    const start = stateFromOnes([1, 2, 4]);
    const F = opIndexOf(1, 2, 3);
    const G = opIndexOf(3, 4, 7);
    const fg = onesOf(applyOp(applyOp(start, F), G)).join(',');
    const gf = onesOf(applyOp(applyOp(start, G), F)).join(',');
    const ff = onesOf(applyOp(applyOp(start, F), F)).join(',');
    const direct = onesOf(fold(fold(start, 1, 2, 3), 3, 4, 7)).join(',');
    const pass = fg === '1,2,3,4,7' && gf === '1,2,3,4' && ff === '1,2,4' && direct === fg;
    return { pass, detail: 'F then G: ' + fg + '; G then F: ' + gf + '; F, F: ' + ff };
  });

  add('relabelings-168-equivariant', () => {
    const list = automorphisms();
    let bad = 0;
    let tried = 0;
    for (const p of list) {
      for (let k = 0; k < 21; k++) {
        const pk = relabelOp(p, k);
        for (let s = 0; s < 128; s++) {
          if (applyOp(relabelState(p, s), pk) !== relabelState(p, applyOp(s, k))) bad += 1;
          tried += 1;
        }
      }
    }
    return { pass: list.length === 168 && bad === 0, detail: list.length + ' relabelings, ' + tried + ' comparisons, ' + bad + ' disagreements' };
  });

  return { ok: checks.every((c) => c.pass), checks };
}
