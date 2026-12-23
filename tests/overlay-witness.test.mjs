// The witness never changes with an overlay: its SVG and its digest are the same before, during and after,
// for every preset, and the witness inside a combined picture is the witness byte for byte.
// Presets only: no held-out and no round-two training seed is run here.
import test from 'node:test';
import assert from 'node:assert/strict';

import { allPresets } from '../src/kernel/presets.js';
import { createSim } from '../src/kernel/manifest2.js';
import { lawFor } from '../src/kernel/lawkit/catalog.js';
import { witnessSvg } from '../src/observe/witness.js';
import { digestText } from '../src/kernel/digest.js';
import { compileOverlay, composeView, VIEWS } from '../src/overlay/compile.js';
import { EXAMPLES } from './overlay-helpers.mjs';
import { PROJECTION } from '../src/projection.js';

function frames() {
  const out = [];
  for (const preset of allPresets()) {
    const sim = createSim(preset.manifest, preset.inputs);
    const law = lawFor(sim.manifest.lawId, sim.manifest.lawVersion);
    for (let i = 0; i < 3 && sim.status === 'ready' && sim.tick < sim.manifest.maxTicks; i++) sim.step();
    out.push({ id: preset.id, sim, law, frame: { law, state: sim.state, tick: sim.tick, runId: 'r-test', modelDigest: 'sha256:test', model: sim.model } });
  }
  return out;
}

test('overlay witness: the witness SVG and digest are identical with and without any overlay, for every preset', () => {
  const all = frames();
  assert.ok(all.length >= 21);
  assert.ok(new Set(all.map((f) => f.law.glyph)).size >= 3, 'every kind of state is covered');
  for (const { id, law, sim, frame } of all) {
    const before = witnessSvg(frame);
    const layout = law.layout(sim.model, sim.state);
    for (const v of EXAMPLES.valid) {
      // the examples are anchored to the seven-point projection: on another layout (E3) they are refused, and the witness is untouched
      if (layout.projectionId !== PROJECTION.id) {
        assert.throws(() => compileOverlay(v.doc, layout), (e) => e.code === 'E_OVERLAY_ANCHOR', id + ' / ' + v.name);
        assert.equal(witnessSvg(frame).svg, before.svg, id + ' / ' + v.name);
        continue;
      }
      const compiled = compileOverlay(v.doc, layout);
      const views = Object.fromEntries(VIEWS.map((view) => [view, composeView(view, before, compiled)]));
      const after = witnessSvg(frame);
      assert.equal(after.svg, before.svg, id + ' / ' + v.name);
      assert.equal(after.meta.witnessDigest, before.meta.witnessDigest);
      assert.equal(before.meta.witnessDigest, digestText(before.svg));
      // witness only: the witness itself
      assert.equal(views.witness.svg, before.svg);
      // combined: the witness group holds the witness byte for byte
      const open = '<g data-part="witness">';
      const start = views.combined.svg.indexOf(open) + open.length;
      const end = views.combined.svg.indexOf('</g><g data-part="overlay"');
      assert.ok(start > open.length && end > start, id + ': the combined picture has a witness group followed by the overlay group');
      assert.equal(views.combined.svg.slice(start, end), before.svg, id + ' / ' + v.name + ': the witness group is byte-equal');
      assert.equal(views.combined.svg.split(open).length, 2, 'one witness group');
      for (const view of VIEWS) assert.equal(views[view].meta.witnessDigest, before.meta.witnessDigest, view);
      assert.notEqual(views.combined.meta.compositionDigest, before.meta.witnessDigest, 'a combined picture never carries the digest of the witness as its own');
      assert.notEqual(views.overlay.meta.compositionDigest, before.meta.witnessDigest);
    }
  }
});

test('overlay witness: an overlay never reaches a run: composing reads the layout only and steps nothing', () => {
  const { law, sim, frame } = frames()[0];
  const tick = sim.tick;
  const stateDigest = law.state.digest(sim.state);
  const steps = sim.steps.length;
  const before = witnessSvg(frame);
  // the layout behind a recorder: which of its fields does the overlay code read?
  const read = new Set();
  const layout = new Proxy(law.layout(sim.model, sim.state), { get(target, key) { if (typeof key === 'string') read.add(key); return target[key]; } });
  // a sim whose step throws, standing where a careless caller might hand one in: nothing may call it
  let stepped = 0;
  const trap = { svg: before.svg, meta: before.meta, sim: { step() { stepped += 1; throw new Error('an overlay stepped a run'); } } };
  for (const v of EXAMPLES.valid) {
    const compiled = compileOverlay(v.doc, layout);
    for (const view of VIEWS) composeView(view, trap, compiled);
  }
  assert.equal(stepped, 0);
  assert.deepEqual([...read].sort(), ['edges', 'projectionId', 'sites', 'viewBox']);
  assert.equal(sim.tick, tick);
  assert.equal(sim.steps.length, steps);
  assert.equal(law.state.digest(sim.state), stateDigest);
  assert.equal(witnessSvg(frame).svg, before.svg);
  // the functions take no law, model or state at all
  assert.equal(compileOverlay.length, 3);
  assert.equal(composeView.length, 3);
});
