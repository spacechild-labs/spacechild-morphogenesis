// The calls every way into the shared surface must answer alike (tests/surface.test.mjs, tests/agent-api.test.mjs,
// tests/bundle.test.mjs). One session, in this order, as role "agent" with the handle below. Not a test file.
// Only development seeds (dd......) and play seeds (ee......) are run; the reserved seeds named here are refused
// before anything is built, which is what the vectors show.

export const HANDLE = 'agent-t1';
const PIPE = 'input bit[7] 1101000 |> fold(L0, target=3) |> fold(L5, target=7) |> observe(state, witness)';
const E1 = 'scm.e1.dissipative';
const RECORD = {
  schema: 'scm/motif-candidate/0.2', id: 'scm.motif.play.kink.play-0-1.walking-twist', label: 'a twist that keeps its width',
  standing: 'seen in play, not tested', derivation: 'unclassed', modelScope: ['scm.play.kink@0.1.0'], featureSchema: 'scm/features/play/0.1',
  witnessTick: null, witnessDigest: null, observationEvidence: [], validation: null, validationReportDigest: null, support: 0, confidence: null,
  knownCounterexamples: [], licence: 'CC0-1.0', proposer: { kind: 'agent', handle: HANDLE },
  declaration: { refersToNoExistingMark: true, aimsAtNoExistingMark: true }, status: 'proposed',
};

/** [verb, args, the code of the refusal or null when the call is answered] */
export const VECTORS = Object.freeze([
  ['list_laws', {}, null],
  ['list_protocols', {}, null],
  ['list_runs', {}, null],
  ['request_experiment', { law: E1, seed: 'dd000001', ticks: 40, dt: 0.01 }, null],
  ['request_experiment', { law: 'scm.e2.phase', seed: 'dd000002', ticks: 30, dt: 0.02 }, null],
  ['request_experiment', { law: 'scm.e0.fano-fold', seed: 'dd000003', ticks: 3, params: { initBits: '1101000' } }, null],
  ['request_experiment', { law: 'scm.e3.growth', seed: 'dd000004', ticks: 12 }, null],
  ['request_experiment', { law: 'scm.play.kink', seed: 'ee000001', ticks: 8 }, null],
  ['request_experiment', { law: E1, seed: 'bb000001', ticks: 5, dt: 0.01 }, 'E_SURFACE_SEED'],
  ['request_experiment', { law: E1, seed: 'a2000001', ticks: 5, dt: 0.01 }, 'E_SURFACE_SEED'],
  ['request_experiment', { law: E1, seed: 'aa000001', ticks: 5, dt: 0.01 }, 'E_SURFACE_SEED'],
  ['request_experiment', { law: E1, seed: 'dd000001', ticks: 5, dt: 0.01, params: { tripleTopology: 'shuffled-triple', tripleSeed: 'cc000001' } }, 'E_SURFACE_SEED'],
  ['request_experiment', { law: 'scm.e3.growth', seed: 'a3000001', ticks: 5 }, 'E_SURFACE_SEED'],
  ['request_experiment', { law: 'scm.play.kink', seed: 'dd000001', ticks: 5 }, 'E_SURFACE_SEED'],
  ['request_experiment', { law: E1, seed: 'ee000001', ticks: 5, dt: 0.01 }, 'E_SURFACE_SEED'],
  ['request_experiment', { law: E1, seed: 'dd000001', ticks: 2001, dt: 0.01 }, 'E_SURFACE_BOUND'],
  ['request_experiment', { law: E1, seed: 'dd000001', ticks: 0, dt: 0.01 }, 'E_SURFACE_ARGS'],
  ['request_experiment', { law: 'scm.not.listed', seed: 'dd000001', ticks: 5 }, 'E_UNKNOWN_LAW'],
  ['request_experiment', { law: E1, seed: 'dd000001', ticks: 5, dt: 0.01, grant: 'x' }, 'E_SURFACE_ARGS'],
  ['request_experiment', { law: E1, seed: 'dd000001', ticks: 5, dt: 0.01, params: { alpha: 99 } }, 'E_PARAM'],
  ['get_manifest', { run: 'r-0000000000000000' }, 'E_SURFACE_RUN'],
  ['get_manifest', { run: '../../config/curators.json' }, 'E_SURFACE_RUN'],
  ['observe_run', { run: 'r-0000000000000000', count: 201 }, 'E_SURFACE_RUN'],
  ['estimate_system', { text: PIPE }, null],
  ['run_system', { text: PIPE }, null],
  ['run_system', { text: 'input real[7] seed=bb000001 dt=0.01 ticks=4' }, 'E_SURFACE_SEED'],
  ['estimate_system', { text: 'input bit[7] 1101000 |> launch(now)' }, 'E_EXPR_OPERATOR'],
  ['resolve_vocabulary', { law: E1 }, null],
  ['read_notebook', {}, null],
  ['list_candidates', {}, null],
  ['draft_proposal', { law: 'scm.play.kink', name: 'walking-twist', label: 'a twist that keeps its width' }, null],
  ['draft_proposal', { law: 'scm.play.kink', name: 'sigil-two', label: 'a twist' }, 'E_CANDIDATE_RESERVED'],
  ['propose_motif', { record: Object.assign({}, RECORD, { status: 'accepted' }) }, 'E_CANDIDATE_STATUS'],
  ['propose_motif', { record: Object.assign({}, RECORD, { standing: 'designed, not a finding', derivation: 'authored', witnessTick: 0, witnessDigest: 'sha256:' + '0'.repeat(64) }) }, 'E_SURFACE_STANDING'],
  ['propose_motif', { record: Object.assign({}, RECORD, { proposer: { kind: 'person', handle: 'someone-else' } }) }, 'E_SURFACE_HOST'],
  ['propose_motif', { record: RECORD }, null],
  ['propose_motif', { record: RECORD }, 'E_CANDIDATE_ID'],
  ['list_candidates', {}, null],
  ['list_runs', {}, null],
  ['get_evidence', {}, null],
  ['promote', {}, 'E_SURFACE_VERB'],
  ['list_runs', { seed: 'bb000001' }, 'E_SURFACE_ARGS'],
]);

export const EXAMPLE_RECORD = RECORD;

/** Run the vectors on a host with the given call function; returns the answers. */
export function runVectors(call, host) {
  return VECTORS.map(([verb, args]) => call(host, verb, args));
}
