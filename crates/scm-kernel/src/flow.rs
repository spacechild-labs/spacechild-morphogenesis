//! What the two continuous laws share: the state of seven real numbers with its drive, the seeded
//! triple weights, the parameter reader, the fixed-step stepper, one step of a run, and a run that
//! keeps every state. Written from docs/LAWS.md (sections 5 to 7 and 10) and docs/CONTRACTS.md.
//!
//! STATES ONLY. The measures of a law (its observer, docs/LAWS.md section 11) and the symbols it
//! emits are not built here, so a continuous run has no observations, events or annotations in
//! this core, and three of the five digests of a run cannot be made. What can be compared with the
//! JavaScript kernel is the state of every tick bit for bit, the state digests, the final state
//! digest, and (for a run with no numeric event) the trace digest.

use crate::law::{Fatal, NumericEvent};
use scm_model::digest::{digest_jsonl, digest_of};
use scm_model::error::{code, fail, Result};
use scm_model::manifest::{model_digest, Checked, LawSpec};
use scm_model::prng::{hex_to_seed, Rng};
use scm_model::topology::TopologySet;
use scm_model::Value;

pub const SITES: usize = 7;
/// |value| above this ends a run as invalid ("overflow"). Nothing is clipped.
pub const OVERFLOW_LIMIT: f64 = 1000.0;

/// Seven values (x or theta, site 1 first) and the drive.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Real7 {
    pub y: [f64; SITES],
    pub u: [f64; SITES],
}

/// A continuous law: a derivative with the drive held fixed, a start, and a step size.
pub trait Flow: LawSpec {
    /// The key of the seven values in a serialized state: `x` or `theta`.
    const STATE_KEY: &'static str;
    /// The schema id inside the state digest.
    const STATE_SCHEMA: &'static str;
    fn dt(model: &Self::Model) -> f64;
    fn start(model: &Self::Model) -> [f64; SITES];
    fn derivative(model: &Self::Model, y: &[f64; SITES], u: &[f64; SITES]) -> [f64; SITES];
}

/// Triples of a resolved topology as zero-based sites, in list order.
pub fn triples_of(topo: &TopologySet) -> Vec<[usize; 3]> {
    match &topo.triple {
        None => Vec::new(),
        Some(t) => t.edges.iter().map(|e| [e[0] as usize - 1, e[1] as usize - 1, e[2] as usize - 1]).collect(),
    }
}

/// One weight, +1 or -1, per triple (docs/LAWS.md, 6.1).
pub fn seeded_weights(seed: u32, count: usize, mode: &str) -> Vec<f64> {
    match mode {
        "all-plus" => vec![1.0; count],
        "all-minus" => vec![-1.0; count],
        _ => {
            let mut r = Rng::new(seed).fork("weights");
            let n_neg = ((3 + r.int(2)) as usize).min(count);
            let mut list: Vec<f64> = (0..count).map(|k| if k < n_neg { -1.0 } else { 1.0 }).collect();
            let mut i = count;
            while i > 1 {
                i -= 1;
                let j = r.int(i as u32 + 1) as usize;
                list.swap(i, j);
            }
            list
        }
    }
}

/// Reads the flat parameters of a manifest. Every refusal is E_PARAM.
pub struct Params<'a> {
    pub values: &'a Value,
}

impl<'a> Params<'a> {
    pub fn of(manifest: &'a Value) -> Params<'a> {
        Params { values: manifest.get("parameters").unwrap_or(&Value::Null) }
    }
    /// An unknown parameter is refused.
    pub fn only(&self, allowed: &[&str]) -> Result<()> {
        if let Some(pairs) = self.values.as_object() {
            for (k, _) in pairs {
                if !allowed.contains(&k.as_str()) {
                    return fail(code::PARAM, format!("unknown parameter \"{}\"", k.chars().take(40).collect::<String>()));
                }
            }
        }
        Ok(())
    }
    pub fn number(&self, key: &str, min: f64, max: f64, default: f64) -> Result<f64> {
        match self.values.get(key) {
            None => Ok(default),
            Some(Value::Num(x)) if x.is_finite() && *x >= min && *x <= max => Ok(*x),
            Some(_) => fail(code::PARAM, format!("{} must be a number from {} to {}", key, min, max)),
        }
    }
    pub fn choice(&self, key: &str, options: &[&'static str], default: &'static str) -> Result<&'static str> {
        match self.values.get(key) {
            None => Ok(default),
            Some(Value::Str(s)) => match options.iter().find(|o| **o == s.as_str()) {
                Some(o) => Ok(o),
                None => fail(code::PARAM, format!("{} must be one of {}", key, options.join(", "))),
            },
            Some(_) => fail(code::PARAM, format!("{} must be one of {}", key, options.join(", "))),
        }
    }
    pub fn boolean(&self, key: &str, default: bool) -> Result<bool> {
        match self.values.get(key) {
            None => Ok(default),
            Some(Value::Bool(b)) => Ok(*b),
            Some(_) => fail(code::PARAM, format!("{} must be true or false", key)),
        }
    }
    /// Seven characters of 0 and 1, site 1 first.
    pub fn bits(&self, key: &str, default: &str) -> Result<[f64; SITES]> {
        let text = match self.values.get(key) {
            None => default,
            Some(Value::Str(s)) => s.as_str(),
            Some(_) => return fail(code::PARAM, format!("{} must be 7 characters of 0 and 1", key)),
        };
        let bytes = text.as_bytes();
        if bytes.len() != SITES || !bytes.iter().all(|b| *b == b'0' || *b == b'1') {
            return fail(code::PARAM, format!("{} must be 7 characters of 0 and 1", key));
        }
        let mut out = [0.0; SITES];
        for (i, b) in bytes.iter().enumerate() {
            out[i] = if *b == b'1' { 1.0 } else { 0.0 };
        }
        Ok(out)
    }
}

/// The manifest seed as a number. The general checks have already required 8 lower-case hex digits.
pub fn seed_of(manifest: &Value) -> Result<u32> {
    match manifest.get("seed").and_then(Value::as_str).and_then(hex_to_seed) {
        Some(s) => Ok(s),
        None => fail(code::PARAM, "seed must be 8 lower-case hex digits"),
    }
}

/// The step size of a manifest. The general checks have already required it and its bounds.
pub fn dt_of(manifest: &Value) -> Result<f64> {
    match manifest.get("dt").and_then(Value::as_f64) {
        Some(dt) => Ok(dt),
        None => fail(code::PARAM, "a continuous law needs dt"),
    }
}

/// The site of an input event (1 to 7) as a zero-based index, and one bounded number. E_INPUT.
pub fn site_and_value(event: &Value, field: &str, limit: f64) -> Result<(usize, f64)> {
    let site = match event.get("site").and_then(Value::as_whole) {
        Some(s) if (1..=SITES as i64).contains(&s) => s as usize - 1,
        _ => return fail(code::INPUT, "site must be a whole number from 1 to 7"),
    };
    match event.get(field).and_then(Value::as_f64) {
        Some(v) if v.is_finite() && v.abs() <= limit => Ok((site, v)),
        _ => fail(code::INPUT, format!("|{}| must be at most {}", field, limit)),
    }
}

/// Classical fourth-order Runge-Kutta, one step (docs/LAWS.md, section 7).
pub fn rk4_step(f: impl Fn(&[f64; SITES]) -> [f64; SITES], y: &[f64; SITES], dt: f64) -> [f64; SITES] {
    let half = dt / 2.0;
    let sixth = dt / 6.0;
    let k1 = f(y);
    let mut w = [0.0; SITES];
    for i in 0..SITES {
        w[i] = y[i] + half * k1[i];
    }
    let k2 = f(&w);
    for i in 0..SITES {
        w[i] = y[i] + half * k2[i];
    }
    let k3 = f(&w);
    for i in 0..SITES {
        w[i] = y[i] + dt * k3[i];
    }
    let k4 = f(&w);
    let mut out = [0.0; SITES];
    for i in 0..SITES {
        out[i] = y[i] + sixth * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]);
    }
    out
}

/// What one step gives back.
#[derive(Debug, Clone)]
pub struct FlowStep {
    pub state: Real7,
    pub numeric_events: Vec<NumericEvent>,
    pub fatal: Option<Fatal>,
}

/// One step, tick -> tick + 1 (docs/LAWS.md, section 10). `events` are the input events of this
/// tick, in order, already validated. The state handed in is never changed.
pub fn flow_step<F: Flow>(model: &F::Model, state: &Real7, events: &[Value]) -> FlowStep {
    let mut work = *state;
    for ev in events {
        let site = ev.get("site").and_then(Value::as_whole).unwrap_or(1) as usize - 1;
        match ev.get("kind").and_then(Value::as_str) {
            Some("drive") => work.u[site] = ev.get("value").and_then(Value::as_f64).unwrap_or(0.0),
            Some("perturb") => work.y[site] += ev.get("delta").and_then(Value::as_f64).unwrap_or(0.0),
            _ => {}
        }
    }
    let u = work.u;
    let next = rk4_step(|y| F::derivative(model, y, &u), &work.y, F::dt(model));
    if let Some(i) = next.iter().position(|v| !v.is_finite()) {
        let event = NumericEvent { kind: "non-finite".into(), site: Some(i as i64 + 1), value: None, detail: "a step gave a value that is not finite; the step is rejected".into() };
        return FlowStep { state: *state, numeric_events: vec![event], fatal: Some(Fatal::NonFinite) };
    }
    let new_state = Real7 { y: next, u };
    if let Some(i) = next.iter().position(|v| v.abs() > OVERFLOW_LIMIT) {
        let event = NumericEvent { kind: "overflow".into(), site: Some(i as i64 + 1), value: Some(next[i]), detail: "|value| above 1000".into() };
        return FlowStep { state: new_state, numeric_events: vec![event], fatal: Some(Fatal::Overflow) };
    }
    FlowStep { state: new_state, numeric_events: Vec::new(), fatal: None }
}

fn numbers(values: &[f64; SITES]) -> Value {
    Value::Arr(values.iter().map(|v| Value::Num(*v)).collect())
}

/// `{"x":[7 numbers],"u":[7 numbers]}` or `{"theta":[...],"u":[...]}`.
pub fn serialize_state<F: Flow>(state: &Real7) -> Value {
    Value::obj(vec![(F::STATE_KEY, numbers(&state.y)), ("u", numbers(&state.u))])
}

/// `digestOf({schema, x|theta, u})`.
pub fn state_digest<F: Flow>(state: &Real7) -> Result<String> {
    digest_of(&Value::obj(vec![("schema", Value::str(F::STATE_SCHEMA)), (F::STATE_KEY, numbers(&state.y)), ("u", numbers(&state.u))]))
}

/// The 64 bits of a double as 16 lower-case hex digits, sign bit first.
pub fn bits_hex(x: f64) -> String {
    format!("{:016x}", x.to_bits())
}

/// A value as the reference kernel RECORDS it. The kernel keeps the state of a tick in its canonical
/// form, and that form has one zero: a minus zero is recorded as plus zero (a start of 0 times -1 is
/// the case that makes one). Stepping keeps the sign; only what is shown of a tick goes through this.
pub fn recorded(x: f64) -> f64 {
    if x == 0.0 {
        0.0
    } else {
        x
    }
}

/// The bits of a value as the reference kernel records it (see `recorded`).
pub fn recorded_bits_hex(x: f64) -> String {
    bits_hex(recorded(x))
}

/// A run of a continuous law, one step at a time. It holds the current state only.
#[derive(Debug, Clone)]
pub struct FlowSim<F: Flow> {
    pub model: F::Model,
    pub manifest: Value,
    events: Vec<Value>,
    cursor: usize,
    pub max_ticks: u32,
    pub tick: u32,
    pub state: Real7,
    pub fatal: Option<Fatal>,
    /// The input events the step into the current tick applied, in order.
    pub inputs_applied: Vec<Value>,
    /// True once any step reported a numeric event.
    pub had_numeric_event: bool,
}

impl<F: Flow> FlowSim<F>
where
    F::Model: Clone,
{
    /// At tick 0, from a manifest and inputs that passed every check.
    pub fn new(checked: Checked<F::Model>) -> FlowSim<F> {
        let events = checked.inputs.get("events").and_then(Value::as_array).cloned().unwrap_or_default();
        let max_ticks = checked.manifest.get("maxTicks").and_then(Value::as_whole).unwrap_or(0) as u32;
        let state = Real7 { y: F::start(&checked.model), u: [0.0; SITES] };
        FlowSim { model: checked.model, manifest: checked.manifest, events, cursor: 0, max_ticks, tick: 0, state, fatal: None, inputs_applied: Vec::new(), had_numeric_event: false }
    }
    /// `ready`, `done` (the last tick is reached) or `invalid` (a step ended the run).
    pub fn status(&self) -> &'static str {
        if self.fatal.is_some() {
            "invalid"
        } else if self.tick >= self.max_ticks {
            "done"
        } else {
            "ready"
        }
    }
    /// One step. False when the run was not `ready` and nothing was done.
    pub fn step(&mut self) -> bool {
        if self.status() != "ready" {
            return false;
        }
        let from = self.cursor;
        while self.cursor < self.events.len() && self.events[self.cursor].get("tick").and_then(Value::as_whole) == Some(self.tick as i64) {
            self.cursor += 1;
        }
        let out = flow_step::<F>(&self.model, &self.state, &self.events[from..self.cursor]);
        self.inputs_applied = self.events[from..self.cursor].to_vec();
        if !out.numeric_events.is_empty() {
            self.had_numeric_event = true;
        }
        match out.fatal {
            // A rejected step commits no new tick; the state stays as it was.
            Some(Fatal::NonFinite) => self.fatal = out.fatal,
            fatal => {
                self.state = out.state;
                self.tick += 1;
                self.fatal = fatal;
            }
        }
        true
    }
}

/// Every state of a run, with what can be said about it without the law's observer.
#[derive(Debug, Clone)]
pub struct StatesRun {
    pub law_id: &'static str,
    pub state_key: &'static str,
    /// `complete` or `invalid`.
    pub status: &'static str,
    pub fatal: Option<Fatal>,
    /// The last tick that has a state.
    pub ticks: u32,
    pub run_id: String,
    pub states: Vec<Real7>,
    pub state_digests: Vec<String>,
    pub final_state: String,
    /// The digest of the trace list, as the JavaScript kernel defines it. None for a run with a
    /// numeric event: the words of such an event are not in docs/LAWS.md, so the record is not built.
    pub trace_digest: Option<String>,
}

/// Run to the last tick (or to the step that ends the run) and keep every state.
pub fn run_states<F: Flow>(law: &F, checked: Checked<F::Model>) -> Result<StatesRun>
where
    F::Model: Clone,
{
    let md = model_digest(&checked.manifest)?;
    let run_id = format!("r-{}", &md["sha256:".len().."sha256:".len() + 16]);
    let mut sim = FlowSim::<F>::new(checked);
    let mut states = vec![sim.state];
    let mut state_digests = vec![state_digest::<F>(&sim.state)?];
    let mut trace = Vec::new();
    let record = |tick: u32, state: &Real7, digest: &str, applied: &[Value]| {
        Value::obj(vec![
            ("schema", Value::str(crate::run::SCHEMA_TRACE)),
            ("runId", Value::str(run_id.clone())),
            ("tick", Value::int(tick as i64)),
            ("state", serialize_state::<F>(state)),
            ("stateDigest", Value::str(digest)),
            ("numericEvents", Value::Arr(Vec::new())),
            ("inputsApplied", Value::Arr(applied.to_vec())),
        ])
    };
    trace.push(record(0, &sim.state, &state_digests[0], &[]));
    while sim.status() == "ready" {
        let before = sim.tick;
        sim.step();
        if sim.tick > before {
            let digest = state_digest::<F>(&sim.state)?;
            trace.push(record(sim.tick, &sim.state, &digest, &sim.inputs_applied));
            states.push(sim.state);
            state_digests.push(digest);
        }
    }
    let trace_digest = if sim.had_numeric_event { None } else { Some(digest_jsonl(&trace)?) };
    Ok(StatesRun {
        law_id: law.id(),
        state_key: F::STATE_KEY,
        status: if sim.fatal.is_some() { "invalid" } else { "complete" },
        fatal: sim.fatal,
        ticks: sim.tick,
        run_id,
        final_state: state_digests.last().cloned().unwrap_or_default(),
        states,
        state_digests,
        trace_digest,
    })
}
