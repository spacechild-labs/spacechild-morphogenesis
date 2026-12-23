//! The model manifest and the input-event file: bounded and checked before anything runs.
//! Contract: docs/CONTRACTS.md, section 6.2. A manifest is data only; it names a law from a fixed
//! list and never carries code.
//!
//! Order of refusal (first failure wins), the same as the JavaScript kernel:
//!   1. not an object; a list anywhere; an object inside a parameter              E_MANIFEST
//!      a number that is not finite anywhere                                      E_NON_FINITE
//!      more than 4,096 values                                                    E_MANIFEST_SIZE
//!   2. canonical size above 64 KiB                                               E_MANIFEST_SIZE
//!   3. unknown field, missing field, wrong type, text over 256 characters, more
//!      than 64 parameters, wrong schema id, bad modelId, wrong revision names    E_MANIFEST
//!   4. unknown law or law version                                                E_UNKNOWN_LAW
//!      numericMode or featureSchema not the law's                                E_MANIFEST
//!   5. bad seed, maxTicks outside 0..10000, bad or misplaced dt                  E_PARAM
//!      a held-out seed of a protocol that covers or reserves the law             E_HELD_OUT_SEED
//!      an unspent training seed of such a protocol                               E_SEED_NOT_RELEASED
//!      (the JavaScript door refuses the seeds of the later protocols before step 1)
//!   6. topology parameters (E_PARAM), then the declared topologyDigest           E_DIGEST_MISMATCH
//!   7. the law's own parameters                                                  E_PARAM
//!   8. inputs (E_INPUT, E_INPUT_SIZE, E_NON_FINITE), then the declared inputDigest  E_DIGEST_MISMATCH
//!
//! Steps 1 to 3 are `check_shape`. Step 4's lookup belongs to whoever holds the list of laws
//! (scm-kernel). Steps 4b to 8 are `check_with_law`.

use crate::digest::{digest_of, is_digest};
use crate::error::{code, fail, Result, ScmError};
use crate::json::{canonical_json, normalized, utf16_len, Value};
use crate::protocol::reserved_seed_refusal;
use crate::topology::{resolve_topology, TopologySet};

pub const SCHEMA_MODEL: &str = "scm/model/0.1";
pub const SCHEMA_INPUT: &str = "scm/input/0.1";
pub const SCHEMA_OBSERVATION: &str = "scm/observation/0.1";
/// The manifest names the reference kernel and renderer. A manifest is the same object whichever
/// implementation runs it, so this implementation requires the same two names.
pub const KERNEL_REVISION: &str = "scm-js/0.1.0";
pub const RENDERER_REVISION: &str = "scm-witness-svg/0.1.0";

pub const MAX_TICKS: f64 = 10000.0;
pub const MAX_INPUT_EVENTS: usize = 20000;
pub const MAX_MANIFEST_BYTES: usize = 65536;
pub const MAX_INPUTS_BYTES: usize = 4194304;
pub const MAX_PARAMETERS: usize = 64;
pub const MAX_STRING: usize = 256;
pub const DT_MIN: f64 = 0.0001;
pub const DT_MAX: f64 = 0.1;
const MAX_SCAN_NODES: usize = 4096;

const FIELDS: [&str; 16] = [
    "schema", "modelId", "lawId", "lawVersion", "topologyDigest", "numericMode", "seed", "dt", "maxTicks",
    "parameters", "inputDigest", "observationSchema", "rendererRevision", "kernelRevision", "featureSchema", "protocolDigest",
];
const TEXT_FIELDS: [&str; 12] = [
    "schema", "modelId", "lawId", "lawVersion", "topologyDigest", "numericMode", "seed",
    "inputDigest", "observationSchema", "rendererRevision", "kernelRevision", "featureSchema",
];

/// One kind of input event a law accepts: its name and the names of its numeric fields
/// (besides `tick` and `kind`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InputKind {
    pub kind: &'static str,
    pub fields: &'static [&'static str],
}

/// The part of a law that validation needs. The dynamic part (`Law`) lives in scm-kernel.
pub trait LawSpec {
    /// What `prepare` freezes for a run.
    type Model;
    fn id(&self) -> &'static str;
    fn version(&self) -> &'static str;
    /// `bit-exact` or `f64-reference`.
    fn numeric_mode(&self) -> &'static str;
    fn feature_schema(&self) -> &'static str;
    fn input_kinds(&self) -> &'static [InputKind];
    /// Check the law's own parameters (E_PARAM) and freeze what a run needs.
    fn prepare(&self, manifest: &Value, topo: &TopologySet) -> Result<Self::Model>;
    /// Check one input event that already passed the general checks (E_INPUT).
    fn validate_input(&self, model: &Self::Model, event: &Value) -> Result<()>;
}

/// What a complete check returns. `manifest` and `inputs` are normalized copies (keys sorted,
/// `-0` made `0`), so a later edit of the caller's values cannot change a run.
#[derive(Debug, Clone)]
pub struct Checked<M> {
    pub manifest: Value,
    pub inputs: Value,
    pub topo: TopologySet,
    pub model: M,
}

/// The empty input file.
pub fn empty_inputs() -> Value {
    Value::obj(vec![("schema", Value::str(SCHEMA_INPUT)), ("events", Value::Arr(vec![]))])
}

/// Digest of an inputs object: `digest_of({schema:'scm/input/0.1', events})`.
pub fn inputs_digest(events: &Value) -> Result<String> {
    digest_of(&Value::obj(vec![("schema", Value::str(SCHEMA_INPUT)), ("events", events.clone())]))
}

/// The identity of a model: the digest of the whole manifest.
pub fn model_digest(manifest: &Value) -> Result<String> {
    digest_of(manifest)
}

fn short(s: &str) -> String {
    s.chars().take(40).collect()
}

fn scan(v: &Value, depth: usize, nodes: &mut usize) -> Result<()> {
    *nodes += 1;
    if *nodes > MAX_SCAN_NODES {
        return fail(code::MANIFEST_SIZE, "the manifest holds too many values");
    }
    match v {
        Value::Null | Value::Str(_) | Value::Bool(_) => Ok(()),
        Value::Num(x) => {
            if x.is_finite() {
                Ok(())
            } else {
                fail(code::NON_FINITE, "the manifest holds a number that is not finite")
            }
        }
        Value::Arr(_) => fail(code::MANIFEST, "the manifest may hold only plain objects, text, numbers, true, false and null (no lists)"),
        Value::Obj(o) => {
            if depth >= 2 {
                return fail(code::MANIFEST, "parameters must be flat: a parameter cannot hold an object");
            }
            for (_, item) in o {
                scan(item, depth + 1, nodes)?;
            }
            Ok(())
        }
    }
}

fn is_model_id(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn is_seed(s: &str) -> bool {
    s.len() == 8 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Steps 1 to 3: everything that can be checked without knowing the law.
pub fn check_shape(manifest: &Value) -> Result<()> {
    let fields = match manifest.as_object() {
        Some(o) => o,
        None => return fail(code::MANIFEST, "a manifest must be an object"),
    };
    let mut nodes = 0;
    scan(manifest, 0, &mut nodes)?;
    if canonical_json(manifest)?.len() > MAX_MANIFEST_BYTES {
        return fail(code::MANIFEST_SIZE, format!("the manifest is larger than {} bytes", MAX_MANIFEST_BYTES));
    }
    for (k, _) in fields {
        if !FIELDS.contains(&k.as_str()) {
            return fail(code::MANIFEST, format!("unknown field \"{}\"", short(k)));
        }
    }
    for k in FIELDS {
        if manifest.get(k).is_none() && k != "dt" {
            return fail(code::MANIFEST, format!("missing field \"{}\"", k));
        }
    }
    let text = |k: &str| manifest.get(k).and_then(Value::as_str).unwrap_or("");
    for k in TEXT_FIELDS {
        match manifest.get(k) {
            Some(Value::Str(s)) => {
                if utf16_len(s) > MAX_STRING {
                    return fail(code::MANIFEST, format!("field \"{}\" is longer than {} characters", k, MAX_STRING));
                }
            }
            _ => return fail(code::MANIFEST, format!("field \"{}\" must be text", k)),
        }
    }
    if manifest.get("maxTicks").and_then(Value::as_f64).is_none() {
        return fail(code::MANIFEST, "field \"maxTicks\" must be a number");
    }
    if let Some(dt) = manifest.get("dt") {
        if dt.as_f64().is_none() {
            return fail(code::MANIFEST, "field \"dt\" must be a number");
        }
    }
    match manifest.get("protocolDigest") {
        Some(Value::Null) => {}
        Some(Value::Str(s)) if is_digest(s) => {}
        _ => return fail(code::MANIFEST, "field \"protocolDigest\" must be null or sha256:<64 hex>"),
    }
    let params = match manifest.get("parameters").and_then(Value::as_object) {
        Some(p) => p,
        None => return fail(code::MANIFEST, "field \"parameters\" must be an object"),
    };
    if params.len() > MAX_PARAMETERS {
        return fail(code::MANIFEST, format!("more than {} parameters", MAX_PARAMETERS));
    }
    for (k, v) in params {
        let len = utf16_len(k);
        if len == 0 || len > MAX_STRING {
            return fail(code::MANIFEST, format!("a parameter name must be 1 to {} characters", MAX_STRING));
        }
        match v {
            Value::Num(_) | Value::Bool(_) => {}
            Value::Str(s) => {
                if utf16_len(s) > MAX_STRING {
                    return fail(code::MANIFEST, format!("parameter \"{}\" is longer than {} characters", short(k), MAX_STRING));
                }
            }
            _ => return fail(code::MANIFEST, format!("parameter \"{}\" must be a number, text or true/false", short(k))),
        }
    }
    if text("schema") != SCHEMA_MODEL {
        return fail(code::MANIFEST, format!("schema must be {}", SCHEMA_MODEL));
    }
    if !is_model_id(text("modelId")) {
        return fail(code::MANIFEST, "modelId may hold only a-z, 0-9 and \"-\"");
    }
    if !is_digest(text("topologyDigest")) {
        return fail(code::MANIFEST, "field \"topologyDigest\" must be sha256:<64 hex>");
    }
    if !is_digest(text("inputDigest")) {
        return fail(code::MANIFEST, "field \"inputDigest\" must be sha256:<64 hex>");
    }
    if text("observationSchema") != SCHEMA_OBSERVATION {
        return fail(code::MANIFEST, format!("observationSchema must be {}", SCHEMA_OBSERVATION));
    }
    if text("rendererRevision") != RENDERER_REVISION {
        return fail(code::MANIFEST, format!("rendererRevision must be {} for this kernel", RENDERER_REVISION));
    }
    if text("kernelRevision") != KERNEL_REVISION {
        return fail(code::MANIFEST, format!("kernelRevision must be {} (the reference kernel a manifest names)", KERNEL_REVISION));
    }
    Ok(())
}

/// Check an input file against a manifest's run length and its law.
///   E_INPUT        not `{schema, events}`, an event that is not an object, more than 16 fields, tick
///                  not a whole number, negative, >= maxTicks or lower than the one before, unknown
///                  kind, unknown or missing field, a field that is not a number, or refused by the law
///   E_INPUT_SIZE   more than 20,000 events, or more than 4 MiB in canonical form
///   E_NON_FINITE   a number that is not finite
pub fn validate_inputs<L: LawSpec>(inputs: &Value, max_ticks: f64, law: &L, model: &L::Model) -> Result<()> {
    let top = match inputs.as_object() {
        Some(o) => o,
        None => return fail(code::INPUT, "inputs must be an object {schema, events}"),
    };
    for (k, _) in top {
        if k != "schema" && k != "events" {
            return fail(code::INPUT, format!("unknown field \"{}\" in inputs", short(k)));
        }
    }
    if inputs.get("schema").and_then(Value::as_str) != Some(SCHEMA_INPUT) {
        return fail(code::INPUT, format!("inputs.schema must be {}", SCHEMA_INPUT));
    }
    let events = match inputs.get("events").and_then(Value::as_array) {
        Some(e) => e,
        None => return fail(code::INPUT, "inputs.events must be a list"),
    };
    if events.len() > MAX_INPUT_EVENTS {
        return fail(code::INPUT_SIZE, format!("more than {} input events", MAX_INPUT_EVENTS));
    }
    let kinds = law.input_kinds();
    let mut size: usize = 32;
    let mut last_tick: f64 = 0.0;
    for (i, ev) in events.iter().enumerate() {
        let wrong = |what: String| -> ScmError { ScmError::new(code::INPUT, format!("input event {}: {}", i, what)) };
        let fields = match ev.as_object() {
            Some(o) => o,
            None => return Err(wrong("must be an object".into())),
        };
        if fields.len() > 16 {
            return Err(wrong("too many fields".into()));
        }
        for (k, v) in fields {
            if let Value::Num(x) = v {
                if !x.is_finite() {
                    return fail(code::NON_FINITE, format!("input event {}: field \"{}\" is not finite", i, short(k)));
                }
            }
        }
        let tick = match ev.get("tick") {
            Some(t) if t.as_whole().is_some() => t.as_f64().unwrap(),
            _ => return Err(wrong("tick must be a whole number".into())),
        };
        if tick < 0.0 {
            return Err(wrong("tick is negative".into()));
        }
        if tick >= max_ticks {
            return Err(wrong(format!("tick {} is not below maxTicks {}", tick, max_ticks)));
        }
        if tick < last_tick {
            return Err(wrong("ticks must not decrease".into()));
        }
        last_tick = tick;
        let kind = match ev.get("kind").and_then(Value::as_str).and_then(|name| kinds.iter().find(|k| k.kind == name)) {
            Some(k) => k,
            None => return Err(wrong("unknown kind".into())),
        };
        for (k, _) in fields {
            if k != "tick" && k != "kind" && !kind.fields.contains(&k.as_str()) {
                return Err(wrong(format!("unknown field \"{}\"", short(k))));
            }
        }
        for f in kind.fields {
            if ev.get(f).and_then(Value::as_f64).is_none() {
                return Err(wrong(format!("field \"{}\" must be a number", f)));
            }
        }
        law.validate_input(model, ev)?;
        size += utf16_len(&canonical_json(ev)?) + 1;
        if size > MAX_INPUTS_BYTES {
            return fail(code::INPUT_SIZE, format!("inputs are larger than {} bytes", MAX_INPUTS_BYTES));
        }
    }
    Ok(())
}

/// Steps 4b to 8, for a manifest that passed `check_shape` and whose law was found.
/// `inputs` None (or JSON null) means the empty input file.
pub fn check_with_law<L: LawSpec>(law: &L, manifest: &Value, inputs: Option<&Value>) -> Result<Checked<L::Model>> {
    let text = |k: &str| manifest.get(k).and_then(Value::as_str).unwrap_or("");
    if text("numericMode") != law.numeric_mode() {
        return fail(code::MANIFEST, format!("numericMode must be {} for law {}", law.numeric_mode(), law.id()));
    }
    if text("featureSchema") != law.feature_schema() {
        return fail(code::MANIFEST, format!("featureSchema must be {} for law {}", law.feature_schema(), law.id()));
    }
    let seed = text("seed");
    if !is_seed(seed) {
        return fail(code::PARAM, "seed must be 8 lower-case hex digits");
    }
    let exact = law.numeric_mode() == "bit-exact";
    // A seed a protocol reserves for this law is not run here, through any door, whatever digest the
    // manifest carries. No grant is read: there is no way to release one in this core. For the exact
    // law that is the corpus seeds of kute-utility-v0.1; it has no held-out split of its own.
    if let Some((refusal, words)) = reserved_seed_refusal(law.id(), seed) {
        return fail(refusal, words);
    }
    let max_ticks = manifest.get("maxTicks").and_then(Value::as_f64).unwrap_or(f64::NAN);
    if !(max_ticks.fract() == 0.0 && (0.0..=MAX_TICKS).contains(&max_ticks)) {
        return fail(code::PARAM, format!("maxTicks must be a whole number from 0 to {}", MAX_TICKS));
    }
    let dt = manifest.get("dt").and_then(Value::as_f64);
    if exact {
        if dt.is_some() {
            return fail(code::PARAM, "a bit-exact law has no dt");
        }
    } else {
        match dt {
            None => return fail(code::PARAM, format!("law {} needs dt", law.id())),
            Some(dt) if !(DT_MIN..=DT_MAX).contains(&dt) => return fail(code::PARAM, format!("dt must be from {} to {}", DT_MIN, DT_MAX)),
            Some(_) => {}
        }
    }

    let frozen = normalized(manifest)?;
    let topo = resolve_topology(frozen.get("parameters").unwrap_or(&Value::Null))?;
    if topo.digest != text("topologyDigest") {
        return fail(code::DIGEST_MISMATCH, "topologyDigest does not match the topology named by the parameters");
    }
    let model = law.prepare(&frozen, &topo)?;

    let empty = empty_inputs();
    let given = match inputs {
        None | Some(Value::Null) => &empty,
        Some(v) => v,
    };
    validate_inputs(given, max_ticks, law, &model)?;
    let events = normalized(given.get("events").unwrap_or(&Value::Null))?;
    let computed = inputs_digest(&events)?;
    if computed != text("inputDigest") {
        return fail(code::DIGEST_MISMATCH, "inputDigest does not match the inputs given");
    }
    let frozen_inputs = Value::Obj(vec![("events".to_string(), events), ("schema".to_string(), Value::str(SCHEMA_INPUT))]);
    Ok(Checked { manifest: frozen, inputs: frozen_inputs, topo, model })
}
