// The Rust core as a WebAssembly module, stepped in a Worker. Served mode only: engine.html starts it, the
// one-file studio never does. It holds no law of its own and decides nothing: it hands text to the module and
// sends back what the module says. The module refuses every reserved seed itself (crates/scm-wasm).
//
// In:  {bytes: ArrayBuffer} once, then {manifest, inputs}
// Out: {ready: true} | {refused: words} | {status: 0|1|2, digests: string[], milliseconds: number[]} | {failed: words}

let x = null;

export function give(ex, manifest, inputs) {
  ex.scm_in_reset();
  for (const b of new TextEncoder().encode(JSON.stringify({ manifest, inputs: inputs || null }))) ex.scm_in_push(b);
}

export function outText(ex) {
  const bytes = new Uint8Array(ex.scm_out_len());
  for (let i = 0; i < bytes.length; i++) bytes[i] = ex.scm_out(i);
  return new TextDecoder().decode(bytes);
}

/** Step a whole run. digests[t] is the state digest of tick t; milliseconds holds one time for each step. */
export function runAll(ex, manifest, inputs, now) {
  give(ex, manifest, inputs);
  if (ex.scm_init() !== 0) return { refused: outText(ex) };
  const digest = () => { ex.scm_state_digest(); return outText(ex); };
  const digests = [digest()];
  const milliseconds = [];
  let status = ex.scm_max_ticks() === 0 ? 1 : 0;
  while (status === 0) {
    const t = now();
    status = ex.scm_step();
    milliseconds.push(now() - t);
    if (status === 0 || status === 1) digests.push(digest());
  }
  return { status, digests, milliseconds };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async (e) => {
    try {
      if (e.data.bytes) {
        x = (await WebAssembly.instantiate(e.data.bytes, {})).instance.exports;
        self.postMessage({ ready: true });
      } else {
        self.postMessage(runAll(x, e.data.manifest, e.data.inputs, () => performance.now()));
      }
    } catch (err) {
      self.postMessage({ failed: String(err && err.message ? err.message : err) });
    }
  };
}
