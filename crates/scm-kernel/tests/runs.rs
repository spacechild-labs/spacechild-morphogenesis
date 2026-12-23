//! The list of laws, the held-out seeds, and the run loop's behaviour outside the plain
//! "run a manifest to its end" path. The digests of whole runs are compared with the JavaScript
//! kernel in conformance.rs; what is checked here against the contract's words only is said so.

use scm_kernel::e0::E0Law;
use scm_kernel::law::{Fatal, Finished, Law, NumericEvent, Observed, Observer, Quality, StepOut, TimeKind};
use scm_kernel::registry::{get_law, replay_verify, run_manifest, validate_manifest, Validated};
use scm_kernel::run::{is_symbol_shape, run_checked, Sim, SimStatus};
use scm_model::error::Result;
use scm_model::json::{canonical_json, parse_json_strict, Value};
use scm_model::manifest::{inputs_digest, Checked, InputKind, LawSpec};
use scm_model::protocol::{held_out_seeds, round_two_train_seeds};
use scm_model::topology::{resolve_topology, TopologySet};
use std::path::PathBuf;

fn manifests() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("experiments").join("manifests")
}
fn read(name: &str) -> Value {
    let path = manifests().join(name);
    parse_json_strict(&std::fs::read_to_string(&path).unwrap_or_else(|_| panic!("{} not found", path.display()))).unwrap()
}
fn text_of<'a>(manifest: &'a Value, key: &str) -> &'a str {
    manifest.get(key).and_then(Value::as_str).unwrap_or("")
}
fn with(manifest: &Value, key: &str, value: Value) -> Value {
    let mut pairs = manifest.as_object().unwrap().clone();
    match pairs.iter_mut().find(|(k, _)| k == key) {
        Some(slot) => slot.1 = value,
        None => pairs.push((key.to_string(), value)),
    }
    Value::Obj(pairs)
}
fn fold_event(tick: i64, a: i64, b: i64, c: i64) -> Value {
    Value::obj(vec![("tick", Value::int(tick)), ("kind", Value::str("fold")), ("a", Value::int(a)), ("b", Value::int(b)), ("c", Value::int(c))])
}

#[test]
fn held_out_seeds_are_refused_for_both_continuous_laws_and_nothing_runs() {
    let seeds = held_out_seeds();
    assert_eq!(seeds.len(), 20);
    for file in ["e1-fano.json", "e1-uncoupled.json", "e2-fano-symmetric.json", "e2-fano-chiral-plus.json"] {
        let base = read(file);
        for seed in &seeds {
            let m = with(&base, "seed", Value::str(seed.clone()));
            let err = validate_manifest(&m, None).unwrap_err();
            assert_eq!(err.code, "E_HELD_OUT_SEED", "{} with seed {}", file, seed);
            assert_eq!(run_manifest(&m, None).unwrap_err().code, "E_HELD_OUT_SEED");
            // Whatever protocol digest the manifest carries, and also with none.
            let no_protocol = with(&m, "protocolDigest", Value::Null);
            assert_eq!(validate_manifest(&no_protocol, None).unwrap_err().code, "E_HELD_OUT_SEED");
            // The refusal comes before the run length and the step are looked at.
            let odd = with(&with(&m, "maxTicks", Value::int(-1)), "dt", Value::Num(9.0));
            assert_eq!(validate_manifest(&odd, None).unwrap_err().code, "E_HELD_OUT_SEED");
        }
        // The seeds next to the list are not on it. Only the decision is asked: now that the
        // continuous laws are built, validating would prepare a model, and nothing is prepared
        // here on a seed of these families.
        for seed in ["bb000000", "bb000015", "aa000001", "a2000000", "a2000015"] {
            assert!(scm_model::protocol::reserved_seed_refusal(text_of(&base, "lawId"), seed).is_none(), "{} with seed {}", file, seed);
        }
        // On its own development seed the manifest is valid. A whole run of a continuous law is
        // still not made here (its observer is not built).
        assert!(validate_manifest(&base, None).is_ok(), "{}", file);
        assert_eq!(run_manifest(&base, None).unwrap_err().code, "E_NOT_IMPLEMENTED", "{}", file);
    }
    // The exact law is exhaustive and has no held-out split: as in the JavaScript kernel, the seed
    // (which it does not use) is not refused. Checked by validation only; nothing is run here.
    let e0 = with(&read("fano-idle.json"), "seed", Value::str("bb000001"));
    assert!(matches!(validate_manifest(&e0, None), Ok(Validated::E0(_))));
}

#[test]
fn the_list_of_laws_is_fixed() {
    assert!(get_law("scm.e0.fano-fold", "0.1.0").is_ok());
    assert!(get_law("scm.e1.dissipative", "0.1.0").is_ok());
    assert!(get_law("scm.e2.phase", "0.1.0").is_ok());
    assert_eq!(get_law("scm.e0.fano-fold", "0.1.1").unwrap_err().code, "E_UNKNOWN_LAW");
    assert_eq!(get_law("scm.e0.fano-fold ", "0.1.0").unwrap_err().code, "E_UNKNOWN_LAW");
    assert_eq!(get_law("", "0.1.0").unwrap_err().code, "E_UNKNOWN_LAW");
    let law = E0Law;
    assert_eq!((law.id(), law.version(), law.numeric_mode(), law.state_kind(), law.time()), ("scm.e0.fano-fold", "0.1.0", "bit-exact", "bits7", TimeKind::Ticks));
    assert_eq!(law.site_values(&11), vec![1.0, 1.0, 0.0, 1.0, 0.0, 0.0, 0.0]);
    assert_eq!(law.distance(&11, &79), 2.0);
    assert_eq!(law.site_diff(&11, &79), vec![0.0, 0.0, -1.0, 0.0, 0.0, 0.0, -1.0]);
    assert_eq!(law.parse_state(&law.serialize_state(&79).unwrap()).unwrap(), 79);
    assert_eq!(law.parse_state(&Value::str("1111001")).unwrap_err().code, "E_STATE_RANGE");
    assert_eq!(law.label_input(&fold_event(0, 2, 1, 3)), "scm.label.e0.op.t-1-2-3");
}

#[test]
fn replay_verify_compares_only_what_is_named() {
    let manifest = read("fano-f-then-g.json");
    let inputs = read("fano-f-then-g.inputs.json");
    let result = run_manifest(&manifest, Some(&inputs)).unwrap();
    let again = replay_verify(&manifest, Some(&inputs), &result.digests.to_value()).unwrap();
    assert!(again.ok && again.mismatches.is_empty());
    let one = Value::obj(vec![("finalState", Value::str(result.digests.final_state.clone()))]);
    assert!(replay_verify(&manifest, Some(&inputs), &one).unwrap().ok);
    let wrong = Value::obj(vec![("trace", Value::str("sha256:00")), ("events", Value::Null)]);
    let r = replay_verify(&manifest, Some(&inputs), &wrong).unwrap();
    assert!(!r.ok && r.mismatches.len() == 1 && r.mismatches[0].artifact == "trace");
    let none = replay_verify(&manifest, Some(&inputs), &Value::Obj(vec![])).unwrap();
    assert!(!none.ok && none.mismatches[0].artifact == "none");
    // The same manifest and inputs give the same result, twice, to the byte.
    let twice = run_manifest(&manifest, Some(&inputs)).unwrap();
    assert_eq!(result.files().unwrap(), twice.files().unwrap());
    // The order of keys in the manifest and the inputs does not change a digest.
    let reordered = Value::Obj(manifest.as_object().unwrap().iter().rev().cloned().collect());
    assert_eq!(run_manifest(&reordered, Some(&inputs)).unwrap().digests, result.digests);
}

#[test]
fn a_sim_steps_takes_extra_events_and_refuses_without_changing() {
    // An idle manifest of two ticks; the folds are given by hand at each step, as a studio would.
    let idle = read("fano-idle.json");
    let checked = match validate_manifest(&idle, None).unwrap() {
        Validated::E0(c) => c,
        other => panic!("fano-idle.json is a manifest of {}", other.law_id()),
    };
    let law = E0Law;
    let mut sim = Sim::new(&law, checked).unwrap();
    assert_eq!((sim.tick, sim.state, sim.status), (0, 11, SimStatus::Ready));
    let early = sim.finish().unwrap();
    assert_eq!((early.status, early.reason.as_str(), early.ticks), ("incomplete", "stopped at tick 0 of 2", 0));

    // Refused events leave the run exactly where it was.
    for (bad, code) in [
        (fold_event(0, 1, 2, 4), "E_INPUT"),
        (Value::obj(vec![("kind", Value::str("drive"))]), "E_INPUT"),
        (Value::obj(vec![("kind", Value::str("fold")), ("a", Value::int(1)), ("b", Value::int(2))]), "E_INPUT"),
        (Value::obj(vec![("kind", Value::str("fold")), ("a", Value::Num(f64::INFINITY)), ("b", Value::int(2)), ("c", Value::int(3))]), "E_NON_FINITE"),
        (Value::Null, "E_INPUT"),
    ] {
        assert_eq!(sim.step_with(&[bad]).unwrap_err().code, code);
        assert_eq!((sim.tick, sim.state, sim.steps.len()), (0, 11, 1));
    }
    // A tick given by the caller is replaced by the current tick.
    let rec = sim.step_with(&[fold_event(99, 2, 1, 3)]).unwrap().clone();
    assert_eq!((rec.tick, rec.quality, rec.symbols.clone(), rec.labels.clone()), (1, Quality::Valid, vec!["scm.fano.e0.transition.set.s3".to_string()], vec!["scm.label.e0.op.t-1-2-3".to_string()]));
    assert_eq!(canonical_json(&rec.inputs_applied[0]).unwrap(), "{\"a\":2,\"b\":1,\"c\":3,\"kind\":\"fold\",\"tick\":0}");
    sim.step_with(&[fold_event(0, 3, 4, 7)]).unwrap();
    assert_eq!((sim.tick, sim.state, sim.status), (2, 79, SimStatus::Done));
    assert_eq!(sim.step().unwrap_err().code, "E_RUN_STATE");
    let done = sim.finish().unwrap();
    assert_eq!((done.status, done.ticks), ("complete", 2));
    // The states are those of the manifest that schedules F then G, so the final state digest is the same.
    let scheduled = run_manifest(&read("fano-f-then-g.json"), Some(&read("fano-f-then-g.inputs.json"))).unwrap();
    assert_eq!(done.digests.final_state, scheduled.digests.final_state);
    assert_eq!(done.metrics, scheduled.metrics);
    assert_eq!(done.events.len(), scheduled.events.len());

    // An idle run: every tick carries the idle label and the "none" symbol; nothing is identified.
    let idle_run = run_manifest(&idle, None).unwrap();
    let labels: Vec<&str> = idle_run.annotations.iter().map(|a| a.get("label").and_then(Value::as_str).unwrap()).collect();
    assert_eq!(labels, vec!["scm.label.e0.idle"; 2]);
    let symbols: Vec<&str> = idle_run.events.iter().map(|e| e.get("event").and_then(Value::as_str).unwrap()).collect();
    assert_eq!(symbols, vec!["scm.run.begin", "scm.fano.e0.state.b1101000", "scm.fano.e0.transition.none", "scm.fano.e0.transition.none", "scm.fano.e0.state.b1101000", "scm.run.end"]);
    // No annotation label ever enters the observed stream.
    for run in [&idle_run, &scheduled, &done] {
        assert!(run.events.iter().all(|e| !e.get("event").and_then(Value::as_str).unwrap().starts_with("scm.label.")));
    }
    // A run of zero ticks is complete at once.
    let empty = Value::Arr(vec![]);
    let zero = with(&with(&idle, "maxTicks", Value::int(0)), "inputDigest", Value::str(inputs_digest(&empty).unwrap()));
    let r = run_manifest(&zero, None).unwrap();
    assert_eq!((r.status, r.ticks, r.trace.len(), r.events.len()), ("complete", 0, 1, 4));
}

#[test]
fn symbol_shape() {
    for good in ["scm.run.begin", "scm.fano.e0.state.b1101000", "scm.a-b.c9"] {
        assert!(is_symbol_shape(good), "{}", good);
    }
    for bad in ["scm", "scm.", "scm..a", "Scm.a", "scm.A", "scm.a_b", "xscm.a", "scm.a.", "scm.a b", "scm.a\n", ""] {
        assert!(!is_symbol_shape(bad), "{:?}", bad);
    }
}

// ---------------------------------------------------------------- a toy law for the two fatal paths
//
// The exact law never overflows and never leaves the finite numbers, so the two ways a run can end
// `invalid` are driven here by a small law made for the test. The expected shapes are the ones the
// contract states (docs/CONTRACTS.md, sections 6.1, 6.3 and 11). This part has NO cross-check
// against the JavaScript kernel yet; it will get one when the continuous laws are built.

struct Toy {
    overflow_at: Option<u32>,
    non_finite_at: Option<u32>,
}

struct ToyObserver {
    seen: u32,
}

impl Observer<f64> for ToyObserver {
    fn observe(&mut self, _tick: u32, _prev: Option<&f64>, state: &f64, _n: &[NumericEvent], _i: &[Value]) -> Result<Observed> {
        self.seen += 1;
        Ok(Observed { descriptors: Value::obj(vec![("x", Value::Num(*state))]), quality: Quality::Valid, symbols: vec!["scm.toy.tick".to_string()] })
    }
    fn finish(&mut self) -> Finished {
        Finished { metrics: Value::obj(vec![("seen", Value::int(self.seen as i64))]), validity: Value::Obj(vec![]), symbols: vec!["scm.toy.end".to_string()] }
    }
}

impl LawSpec for Toy {
    type Model = ();
    fn id(&self) -> &'static str {
        "scm.test.toy"
    }
    fn version(&self) -> &'static str {
        "0.0.0"
    }
    fn numeric_mode(&self) -> &'static str {
        "f64-reference"
    }
    fn feature_schema(&self) -> &'static str {
        "scm/features/toy/0.0"
    }
    fn input_kinds(&self) -> &'static [InputKind] {
        &[]
    }
    fn prepare(&self, _m: &Value, _t: &TopologySet) -> Result<()> {
        Ok(())
    }
    fn validate_input(&self, _model: &(), _event: &Value) -> Result<()> {
        Ok(())
    }
}

impl Law for Toy {
    type State = f64;
    type Observer = ToyObserver;
    fn state_kind(&self) -> &'static str {
        "real1"
    }
    fn state_schema(&self) -> &'static str {
        "scm/state/toy/0.0"
    }
    fn time(&self) -> TimeKind {
        TimeKind::Dt { min: 0.0001, max: 0.1 }
    }
    fn symbol_prefix(&self) -> &'static str {
        "scm.toy."
    }
    fn idle_label(&self) -> Option<&'static str> {
        None
    }
    fn init(&self, _model: &()) -> f64 {
        0.0
    }
    fn step(&self, _model: &(), state: &f64, _events: &[Value], tick: u32) -> Result<StepOut<f64>> {
        if self.non_finite_at == Some(tick) {
            let e = NumericEvent { kind: "non-finite".into(), site: Some(1), value: Some(f64::NAN), detail: "x left the finite numbers".into() };
            return Ok(StepOut { state: f64::NAN, numeric_events: vec![e], fatal: Some(Fatal::NonFinite) });
        }
        if self.overflow_at == Some(tick) {
            let e = NumericEvent { kind: "overflow".into(), site: Some(1), value: Some(2000.0), detail: "above 1000".into() };
            return Ok(StepOut { state: 2000.0, numeric_events: vec![e], fatal: Some(Fatal::Overflow) });
        }
        Ok(StepOut { state: state + 1.0, numeric_events: vec![], fatal: None })
    }
    fn serialize_state(&self, state: &f64) -> Result<Value> {
        Ok(Value::obj(vec![("x", Value::Num(*state))]))
    }
    fn parse_state(&self, value: &Value) -> Result<f64> {
        Ok(value.get("x").and_then(Value::as_f64).unwrap_or(0.0))
    }
    fn state_digest(&self, state: &f64) -> Result<String> {
        scm_model::digest::digest_of(&Value::obj(vec![("schema", Value::str("scm/state/toy/0.0")), ("x", Value::Num(*state))]))
    }
    fn site_values(&self, state: &f64) -> Vec<f64> {
        vec![*state]
    }
    fn distance(&self, a: &f64, b: &f64) -> f64 {
        (a - b).abs()
    }
    fn site_diff(&self, a: &f64, b: &f64) -> Vec<f64> {
        vec![a - b]
    }
    fn label_input(&self, _event: &Value) -> String {
        "scm.label.toy".to_string()
    }
    fn create_observer(&self, _model: &()) -> ToyObserver {
        ToyObserver { seen: 0 }
    }
}

fn toy_checked(max_ticks: i64) -> Checked<()> {
    Checked {
        manifest: Value::obj(vec![("modelId", Value::str("toy")), ("maxTicks", Value::int(max_ticks))]),
        inputs: scm_model::manifest::empty_inputs(),
        topo: resolve_topology(&Value::Obj(vec![])).unwrap(),
        model: (),
    }
}

fn field<'a>(v: &'a Value, key: &str) -> &'a Value {
    v.get(key).unwrap_or(&Value::Null)
}

#[test]
fn an_overflow_is_recorded_and_ends_the_run_invalid() {
    let r = run_checked(&Toy { overflow_at: Some(2), non_finite_at: None }, toy_checked(10)).unwrap();
    assert_eq!((r.status, r.reason.as_str(), r.ticks), ("invalid", "overflow at tick 3: the run was stopped", 3));
    // The step that overflowed is written (its state can be written), marked invalid.
    assert_eq!((r.trace.len(), r.observations.len()), (4, 4));
    let last = r.observations.last().unwrap();
    assert_eq!(field(last, "quality"), &Value::str("invalid"));
    assert_eq!(canonical_json(field(r.trace.last().unwrap(), "numericEvents")).unwrap(), "[{\"detail\":\"above 1000\",\"kind\":\"overflow\",\"site\":1,\"value\":2000}]");
    let stream: Vec<(i64, &str, &str)> = r.events.iter().map(|e| (field(e, "tick").as_whole().unwrap(), field(e, "event").as_str().unwrap(), field(e, "quality").as_str().unwrap())).collect();
    assert_eq!(
        stream,
        vec![
            (0, "scm.run.begin", "valid"),
            (0, "scm.toy.tick", "valid"),
            (1, "scm.toy.tick", "valid"),
            (2, "scm.toy.tick", "valid"),
            (3, "scm.toy.tick", "invalid"),
            (3, "scm.numeric.overflow", "invalid"),
            (3, "scm.toy.end", "invalid"),
            (3, "scm.run.end", "invalid"),
        ]
    );
    let seqs: Vec<i64> = r.events.iter().map(|e| field(e, "seq").as_whole().unwrap()).collect();
    assert_eq!(seqs, (0..8).collect::<Vec<i64>>());
    assert_eq!(canonical_json(&r.metrics).unwrap(), "{\"seen\":4}");
}

#[test]
fn a_step_that_is_not_finite_is_rejected_and_closes_the_trace_with_a_null_state() {
    let r = run_checked(&Toy { overflow_at: None, non_finite_at: Some(1) }, toy_checked(10)).unwrap();
    assert_eq!((r.status, r.reason.as_str(), r.ticks), ("invalid", "non-finite in the step from tick 1 to 2: the step was rejected", 1));
    // Tick and state stay at the last good ones; the trace gets one closing record; observations do not.
    assert_eq!((r.trace.len(), r.observations.len()), (3, 2));
    let closing = r.trace.last().unwrap();
    assert_eq!((field(closing, "tick"), field(closing, "state"), field(closing, "stateDigest")), (&Value::int(2), &Value::Null, &Value::Null));
    // A value that is not finite is written as null, never as a number.
    assert_eq!(canonical_json(field(closing, "numericEvents")).unwrap(), "[{\"detail\":\"x left the finite numbers\",\"kind\":\"non-finite\",\"site\":1,\"value\":null}]");
    let stream: Vec<(i64, &str, &str)> = r.events.iter().map(|e| (field(e, "tick").as_whole().unwrap(), field(e, "event").as_str().unwrap(), field(e, "quality").as_str().unwrap())).collect();
    assert_eq!(
        stream,
        vec![
            (0, "scm.run.begin", "valid"),
            (0, "scm.toy.tick", "valid"),
            (1, "scm.toy.tick", "valid"),
            (2, "scm.numeric.nonfinite", "invalid"),
            (1, "scm.toy.end", "invalid"),
            (2, "scm.run.end", "invalid"),
        ]
    );
    assert_eq!(r.digests.final_state, Toy { overflow_at: None, non_finite_at: None }.state_digest(&1.0).unwrap());
    // A run with neither is complete, and a second run is the same to the byte.
    let ok = run_checked(&Toy { overflow_at: None, non_finite_at: None }, toy_checked(5)).unwrap();
    assert_eq!((ok.status, ok.ticks, ok.trace.len()), ("complete", 5, 6));
    assert_eq!(ok.files().unwrap(), run_checked(&Toy { overflow_at: None, non_finite_at: None }, toy_checked(5)).unwrap().files().unwrap());
}

// Regression (review of stage 12): the JavaScript kernel also refuses the twenty round-two training
// seeds, with E_SEED_NOT_RELEASED, until a release grant exists. This core answered
// E_NOT_IMPLEMENTED for them. It now refuses them in the same place, and it reads no grant.
#[test]
fn round_two_training_seeds_are_refused_for_both_continuous_laws_and_nothing_runs() {
    let seeds = round_two_train_seeds();
    assert_eq!(seeds.len(), 20);
    assert_eq!((seeds[0].as_str(), seeds[19].as_str()), ("a2000001", "a2000014"));
    for file in ["e1-fano.json", "e1-uncoupled.json", "e2-fano-symmetric.json", "e2-fano-chiral-plus.json"] {
        let base = read(file);
        for seed in &seeds {
            let m = with(&base, "seed", Value::str(seed.clone()));
            assert_eq!(validate_manifest(&m, None).unwrap_err().code, "E_SEED_NOT_RELEASED", "{} with seed {}", file, seed);
            assert_eq!(run_manifest(&m, None).unwrap_err().code, "E_SEED_NOT_RELEASED");
            let no_protocol = with(&m, "protocolDigest", Value::Null);
            assert_eq!(validate_manifest(&no_protocol, None).unwrap_err().code, "E_SEED_NOT_RELEASED");
            // The refusal comes before the run length and the step are looked at.
            let odd = with(&with(&m, "maxTicks", Value::int(-1)), "dt", Value::Num(9.0));
            assert_eq!(validate_manifest(&odd, None).unwrap_err().code, "E_SEED_NOT_RELEASED");
        }
    }
    // The exact law has no held-out split; validation only, nothing is run here.
    let e0 = with(&read("fano-idle.json"), "seed", Value::str("a2000001"));
    assert!(matches!(validate_manifest(&e0, None), Ok(Validated::E0(_))));
}
