// engine.html: run one preset in the JavaScript kernel and in the Rust core (WebAssembly, in a Worker) and
// compare the state digest of every tick. Served mode only (node scripts/serve.mjs).
import { enginePresets, runReference, compareRuns, p95 } from './compare.js';

const $ = (id) => document.getElementById(id);
const say = (text) => { $('answer').textContent = text; };
const presets = enginePresets();
for (const p of presets) $('preset').append(new Option(p.title, p.id));

function ask(worker, message, transfer) {
  return new Promise((resolve, reject) => {
    worker.onmessage = (e) => (e.data.failed ? reject(new Error(e.data.failed)) : resolve(e.data));
    worker.onerror = (e) => reject(new Error(e.message || 'the Worker could not start'));
    worker.postMessage(message, transfer || []);
  });
}

async function start() {
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') throw new Error('this browser offers no Worker or no WebAssembly');
  const answer = await fetch('wasm/scm_wasm.wasm');
  if (!answer.ok) throw new Error('wasm/scm_wasm.wasm was not served');
  const bytes = await answer.arrayBuffer();
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  await ask(worker, { bytes }, [bytes]);
  return worker;
}

const ms = (v) => (v === null ? 'none' : v.toFixed(3) + ' ms');

start().then((worker) => {
  say('Both engines are ready.');
  $('run').disabled = false;
  $('run').addEventListener('click', async () => {
    $('run').disabled = true;
    say('Running.');
    try {
      const p = presets.find((q) => q.id === $('preset').value);
      const reference = runReference(p.manifest, p.inputs, () => performance.now());
      const other = await ask(worker, { manifest: p.manifest, inputs: p.inputs || null });
      if (other.refused) { say('The Rust core refused the run: ' + other.refused); return; }
      const c = compareRuns(reference, other);
      say((c.same
        ? 'Same: all ' + c.ticks + ' state digests are equal, and both runs end alike.'
        : 'DIFFERENT: ' + (c.firstDifference === null ? 'the runs do not end alike.' : 'the first difference is at tick ' + c.firstDifference + '.'))
        + ' 95 of 100 steps took less than ' + ms(p95(reference.milliseconds)) + ' (JavaScript, with the measures) and ' + ms(p95(other.milliseconds)) + ' (Rust, states only).');
    } catch (err) {
      say('Failed: ' + err.message);
    } finally {
      $('run').disabled = false;
    }
  });
}).catch((err) => say('The second engine is not available here: ' + err.message + ' The studio does not need it.'));
