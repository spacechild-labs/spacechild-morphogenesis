//! Run, step and exact replay. Contract: docs/CONTRACTS.md, section 6.3.
//!
//! Rules this file keeps:
//!   - Time is whole ticks. No clock is read; no wall-clock value enters a record or a digest.
//!   - The observed stream (events) is made from states only. Labels of what was applied go to the
//!     separate annotation stream. A symbol that looks like a label is refused (E_SYMBOL).
//!   - A step the law reports as fatal ends the run as `invalid`. If the new state can still be
//!     written (an overflow) the step is recorded, marked invalid. If it cannot (a value that is not
//!     finite) the step is rejected: tick and state stay at the last good ones and the trace gets
//!     one closing record with state null.
//!   - Exact rerun: the same manifest and inputs give the same five digests.

use crate::law::{Fatal, Finished, Law, NumericEvent, Observer, Quality};
use scm_model::digest::{digest_text, to_jsonl};
use scm_model::error::{code, fail, Result};
use scm_model::json::{canonical_json, normalized, pretty_json, utf16_len, Value};
use scm_model::manifest::{model_digest, Checked, MAX_INPUT_EVENTS, MAX_STRING};

pub const SCHEMA_TRACE: &str = "scm/trace/0.1";
pub const SCHEMA_OBSERVATION: &str = "scm/observation/0.1";
pub const SCHEMA_EVENT: &str = "scm/event/0.1";
pub const SCHEMA_ANNOTATION: &str = "scm/annotation/0.1";
pub const SCHEMA_RESULT: &str = "scm/result/0.1";
pub const SYM_RUN_BEGIN: &str = "scm.run.begin";
pub const SYM_RUN_END: &str = "scm.run.end";
pub const SYM_NUMERIC_OVERFLOW: &str = "scm.numeric.overflow";
pub const SYM_NUMERIC_NONFINITE: &str = "scm.numeric.nonfinite";
/// The one instance id of this slice (no coupled instances yet).
pub const INSTANCE: &str = "a";
/// 32 MiB of observation export for one job.
pub const MAX_EXPORT_BYTES: usize = 33554432;
const LABEL_ROOT: &str = "scm.label.";

/// True for `scm` followed by one or more `.` + (a-z, 0-9, `-`)+ parts.
pub fn is_symbol_shape(s: &str) -> bool {
    let mut parts = s.split('.');
    if parts.next() != Some("scm") {
        return false;
    }
    let mut count = 0;
    for part in parts {
        if part.is_empty() || !part.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') {
            return false;
        }
        count += 1;
    }
    count >= 1
}

fn check_symbol(s: &str) -> Result<()> {
    if utf16_len(s) > MAX_STRING || !is_symbol_shape(s) {
        return fail(code::SYMBOL, format!("not a valid symbol: {}", s.chars().take(80).collect::<String>()));
    }
    if s.starts_with(LABEL_ROOT) {
        return fail(code::SYMBOL, format!("a label was offered as an observed symbol: {}", s));
    }
    Ok(())
}

fn check_label(s: &str) -> Result<()> {
    if utf16_len(s) > MAX_STRING || !is_symbol_shape(s) || !s.starts_with(LABEL_ROOT) {
        return fail(code::SYMBOL, format!("not a valid annotation label: {}", s.chars().take(80).collect::<String>()));
    }
    Ok(())
}

fn numeric_symbol(fatal: Fatal) -> &'static str {
    match fatal {
        Fatal::NonFinite => SYM_NUMERIC_NONFINITE,
        Fatal::Overflow => SYM_NUMERIC_OVERFLOW,
    }
}

/// A numeric event as it is written: a value that is not finite becomes null.
fn numeric_event_value(e: &NumericEvent) -> Value {
    let mut detail = String::new();
    let mut units = 0;
    for c in e.detail.chars() {
        units += c.len_utf16();
        if units > MAX_STRING {
            break;
        }
        detail.push(c);
    }
    Value::obj(vec![
        ("kind", Value::str(e.kind.clone())),
        ("site", e.site.map(Value::int).unwrap_or(Value::Null)),
        ("value", e.value.filter(|v| v.is_finite()).map(Value::Num).unwrap_or(Value::Null)),
        ("detail", Value::Str(detail)),
    ])
}

/// One tick of a run. For a rejected step `state` and `state_digest` are None.
#[derive(Debug, Clone)]
pub struct StepRecord {
    pub tick: u32,
    pub state: Option<Value>,
    pub state_digest: Option<String>,
    pub numeric_events: Vec<Value>,
    pub inputs_applied: Vec<Value>,
    pub descriptors: Value,
    pub quality: Quality,
    pub symbols: Vec<String>,
    pub labels: Vec<String>,
}

/// Where a Sim stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SimStatus {
    Ready,
    Invalid,
    Done,
}

impl SimStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            SimStatus::Ready => "ready",
            SimStatus::Invalid => "invalid",
            SimStatus::Done => "done",
        }
    }
}

/// The five digests of a run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Digests {
    pub trace: String,
    pub observations: String,
    pub events: String,
    pub annotations: String,
    pub final_state: String,
}

pub const DIGEST_NAMES: [&str; 5] = ["trace", "observations", "events", "annotations", "finalState"];
/// The four record lists of a run, each written as `<name>.jsonl`.
pub const LIST_NAMES: [&str; 4] = ["trace", "observations", "events", "annotations"];

impl Digests {
    pub fn get(&self, name: &str) -> Option<&str> {
        match name {
            "trace" => Some(&self.trace),
            "observations" => Some(&self.observations),
            "events" => Some(&self.events),
            "annotations" => Some(&self.annotations),
            "finalState" => Some(&self.final_state),
            _ => None,
        }
    }
    pub fn to_value(&self) -> Value {
        Value::obj(DIGEST_NAMES.iter().map(|n| (*n, Value::str(self.get(n).unwrap()))).collect())
    }
}

/// The result of a run: the four record lists, their digests, and the observer's closing answer.
#[derive(Debug, Clone)]
pub struct RunResult {
    /// `complete`, `invalid` or `incomplete`.
    pub status: &'static str,
    pub reason: String,
    /// `r-` + the first 16 hex digits of the model digest.
    pub run_id: String,
    pub model_digest: String,
    pub manifest: Value,
    pub inputs: Value,
    pub ticks: u32,
    pub trace: Vec<Value>,
    pub observations: Vec<Value>,
    pub events: Vec<Value>,
    pub annotations: Vec<Value>,
    pub digests: Digests,
    pub metrics: Value,
    pub validity: Value,
}

impl RunResult {
    /// The result without the manifest, the inputs and the four lists, with keys in the order the
    /// JavaScript command line writes them into result.json.
    pub fn summary(&self) -> Value {
        Value::obj(vec![
            ("schema", Value::str(SCHEMA_RESULT)),
            ("status", Value::str(self.status)),
            ("reason", Value::str(self.reason.clone())),
            ("runId", Value::str(self.run_id.clone())),
            ("modelDigest", Value::str(self.model_digest.clone())),
            ("ticks", Value::int(self.ticks as i64)),
            ("digests", self.digests.to_value()),
            ("metrics", self.metrics.clone()),
            ("validity", self.validity.clone()),
        ])
    }
    /// The files of a run folder, as (name, text), in the order they are written: manifest.json,
    /// inputs.json, the four .jsonl lists, then result.json (the summary plus `artifacts`, the
    /// digest of each of the six files before it). Byte for byte what `node scripts/scm.mjs run`
    /// writes for the same run. meta.json (machine facts, never digested) is not part of this.
    pub fn files(&self) -> Result<Vec<(String, String)>> {
        let mut files: Vec<(String, String)> = vec![
            ("manifest.json".into(), canonical_json(&self.manifest)? + "\n"),
            ("inputs.json".into(), canonical_json(&self.inputs)? + "\n"),
        ];
        for name in LIST_NAMES {
            files.push((format!("{}.jsonl", name), to_jsonl(self.list(name).unwrap())?));
        }
        let artifacts = Value::Obj(files.iter().map(|(name, text)| (name.clone(), Value::str(digest_text(text)))).collect());
        let mut summary = match self.summary() {
            Value::Obj(pairs) => pairs,
            _ => unreachable!(),
        };
        summary.push(("artifacts".to_string(), artifacts));
        files.push(("result.json".into(), pretty_json(&Value::Obj(summary))? + "\n"));
        Ok(files)
    }
    pub fn list(&self, name: &str) -> Option<&Vec<Value>> {
        match name {
            "trace" => Some(&self.trace),
            "observations" => Some(&self.observations),
            "events" => Some(&self.events),
            "annotations" => Some(&self.annotations),
            _ => None,
        }
    }
}

struct Seen {
    descriptors: Value,
    quality: Quality,
    symbols: Vec<String>,
}

fn observe_step<L: Law>(
    observer: &mut L::Observer,
    tick: u32,
    prev: Option<&L::State>,
    state: &L::State,
    numeric_events: &[NumericEvent],
    inputs: &[Value],
) -> Result<Seen> {
    let seen = observer.observe(tick, prev, state, numeric_events, inputs)?;
    for s in &seen.symbols {
        check_symbol(s)?;
    }
    Ok(Seen { descriptors: normalized(&seen.descriptors)?, quality: seen.quality, symbols: seen.symbols })
}

struct View {
    steps: Vec<StepRecord>,
    fin: Finished,
}

fn clean_finish(fin: Finished) -> Result<Finished> {
    for s in &fin.symbols {
        check_symbol(s)?;
    }
    Ok(Finished { metrics: normalized(&fin.metrics)?, validity: normalized(&fin.validity)?, symbols: fin.symbols })
}

/// A run in progress. One path for everything: a command line and a test both go through it.
pub struct Sim<'a, L: Law> {
    law: &'a L,
    pub manifest: Value,
    pub inputs: Value,
    pub model: L::Model,
    pub tick: u32,
    pub state: L::State,
    pub status: SimStatus,
    /// One record per tick 0..tick. Read, do not change.
    pub steps: Vec<StepRecord>,
    states: Vec<L::State>,
    raw_numeric: Vec<Vec<NumericEvent>>,
    observer: L::Observer,
    live_finish: Option<Finished>,
    max_ticks: u32,
    cursor: usize,
    recorded: usize,
    rejected: Option<StepRecord>,
    reason: String,
    committed_fatal: Option<Fatal>,
}

impl<'a, L: Law> Sim<'a, L> {
    /// Build a Sim at tick 0 from parts that validation already checked.
    pub fn new(law: &'a L, checked: Checked<L::Model>) -> Result<Sim<'a, L>> {
        let Checked { manifest, inputs, model, .. } = checked;
        let max_ticks = manifest.get("maxTicks").and_then(Value::as_whole).unwrap_or(0) as u32;
        let state = law.init(&model);
        let mut observer = law.create_observer(&model);
        let seen = observe_step::<L>(&mut observer, 0, None, &state, &[], &[])?;
        let first = StepRecord {
            tick: 0,
            state: Some(normalized(&law.serialize_state(&state)?)?),
            state_digest: Some(law.state_digest(&state)?),
            numeric_events: Vec::new(),
            inputs_applied: Vec::new(),
            descriptors: seen.descriptors,
            quality: seen.quality,
            symbols: seen.symbols,
            labels: Vec::new(),
        };
        Ok(Sim {
            law,
            manifest,
            inputs,
            model,
            tick: 0,
            states: vec![state.clone()],
            state,
            status: if max_ticks == 0 { SimStatus::Done } else { SimStatus::Ready },
            steps: vec![first],
            raw_numeric: vec![Vec::new()],
            observer,
            live_finish: None,
            max_ticks,
            cursor: 0,
            recorded: 0,
            rejected: None,
            reason: String::new(),
            committed_fatal: None,
        })
    }

    fn scheduled(&self) -> &[Value] {
        self.inputs.get("events").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
    }

    fn labels_for(&self, events: &[Value]) -> Result<Vec<String>> {
        let mut labels = Vec::new();
        for ev in events {
            let label = self.law.label_input(ev);
            check_label(&label)?;
            labels.push(label);
        }
        if labels.is_empty() {
            if let Some(idle) = self.law.idle_label() {
                check_label(idle)?;
                labels.push(idle.to_string());
            }
        }
        Ok(labels)
    }

    /// One step, tick -> tick + 1, with the scheduled inputs of this tick.
    pub fn step(&mut self) -> Result<&StepRecord> {
        self.step_with(&[])
    }

    /// One step. Scheduled inputs of this tick come first, then `extra` in order. Extra events get
    /// tick = the current tick and pass the same checks as a file of inputs. E_RUN_STATE if the run
    /// is not `ready`. A refused event or a law that fails leaves the run exactly where it was.
    pub fn step_with(&mut self, extra: &[Value]) -> Result<&StepRecord> {
        if self.status != SimStatus::Ready {
            return fail(code::RUN_STATE, format!("this run is {} at tick {} and cannot step", self.status.as_str(), self.tick));
        }
        let tick = self.tick;

        // Part 1: everything that can refuse. Nothing of the run is changed in this part.
        let mut events: Vec<Value> = Vec::new();
        let mut taken = self.cursor;
        {
            let scheduled = self.scheduled();
            while taken < scheduled.len() && scheduled[taken].get("tick").and_then(Value::as_whole) == Some(tick as i64) {
                events.push(scheduled[taken].clone());
                taken += 1;
            }
        }
        if !extra.is_empty() {
            if self.recorded + events.len() + extra.len() > MAX_INPUT_EVENTS {
                return fail(code::INPUT_SIZE, format!("more than {} input events", MAX_INPUT_EVENTS));
            }
            let kinds = self.law.input_kinds();
            for raw in extra {
                let fields = match raw.as_object() {
                    Some(o) => o,
                    None => return fail(code::INPUT, "an input event must be an object"),
                };
                let mut ev: Vec<(String, Value)> = Vec::new();
                for (k, v) in fields {
                    if matches!(v, Value::Num(x) if !x.is_finite()) {
                        return fail(code::NON_FINITE, format!("field \"{}\" of an input event is not finite", k));
                    }
                    if k != "tick" {
                        ev.push((k.clone(), v.clone()));
                    }
                }
                ev.push(("tick".to_string(), Value::int(tick as i64)));
                let ev = Value::Obj(ev);
                let kind = match ev.get("kind").and_then(Value::as_str).and_then(|name| kinds.iter().find(|k| k.kind == name)) {
                    Some(k) => k,
                    None => return fail(code::INPUT, "unknown kind of input event"),
                };
                for (k, _) in ev.as_object().unwrap() {
                    if k != "tick" && k != "kind" && !kind.fields.contains(&k.as_str()) {
                        return fail(code::INPUT, format!("unknown field \"{}\" in an input event", k));
                    }
                }
                for f in kind.fields {
                    if ev.get(f).and_then(Value::as_f64).is_none() {
                        return fail(code::INPUT, format!("field \"{}\" of an input event must be a number", f));
                    }
                }
                self.law.validate_input(&self.model, &ev)?;
                events.push(normalized(&ev)?);
            }
        }
        let labels = self.labels_for(&events)?;
        let out = self.law.step(&self.model, &self.state, &events, tick)?;
        let fatal = out.fatal;
        let numeric_values: Vec<Value> = out.numeric_events.iter().map(numeric_event_value).collect();
        let serial = if fatal == Some(Fatal::NonFinite) {
            None
        } else {
            match self.law.serialize_state(&out.state).and_then(|v| normalized(&v)) {
                Ok(v) => Some(v),
                Err(err) => {
                    if fatal.is_none() {
                        return Err(err);
                    }
                    None
                }
            }
        };
        let record = match serial {
            Some(serial) => {
                let seen = observe_step::<L>(&mut self.observer, tick + 1, Some(&self.state), &out.state, &out.numeric_events, &events)?;
                let mut symbols = seen.symbols;
                if let Some(f) = fatal {
                    if !symbols.iter().any(|s| s == numeric_symbol(f)) {
                        symbols.push(numeric_symbol(f).to_string());
                    }
                }
                Some(StepRecord {
                    tick: tick + 1,
                    state: Some(serial),
                    state_digest: Some(self.law.state_digest(&out.state)?),
                    numeric_events: numeric_values.clone(),
                    inputs_applied: events.clone(),
                    descriptors: seen.descriptors,
                    quality: if fatal.is_some() { Quality::Invalid } else { seen.quality },
                    symbols,
                    labels: labels.clone(),
                })
            }
            None => None,
        };

        // Part 2: commit. Nothing below can refuse.
        self.cursor = taken;
        self.recorded += events.len();
        self.live_finish = None;
        match record {
            None => {
                let fatal = fatal.expect("a step without a state is a fatal one");
                self.status = SimStatus::Invalid;
                self.reason = format!("{} in the step from tick {} to {}: the step was rejected", fatal.as_str(), tick, tick + 1);
                self.rejected = Some(StepRecord {
                    tick: tick + 1,
                    state: None,
                    state_digest: None,
                    numeric_events: numeric_values,
                    inputs_applied: events,
                    descriptors: Value::Obj(vec![]),
                    quality: Quality::Invalid,
                    symbols: vec![numeric_symbol(fatal).to_string()],
                    labels,
                });
                Ok(self.rejected.as_ref().unwrap())
            }
            Some(record) => {
                self.state = out.state.clone();
                self.states.push(out.state);
                self.raw_numeric.push(out.numeric_events);
                self.tick = tick + 1;
                self.steps.push(record);
                if let Some(f) = fatal {
                    self.committed_fatal = Some(f);
                    self.status = SimStatus::Invalid;
                    self.reason = format!("{} at tick {}: the run was stopped", f.as_str(), self.tick);
                } else if self.tick == self.max_ticks {
                    self.status = SimStatus::Done;
                }
                Ok(self.steps.last().unwrap())
            }
        }
    }

    /// Show the recorded states to a fresh observer and return its records and its closing answer.
    /// The live observer is not touched. This is what a replay of the same states sees.
    fn reobserve(&self) -> Result<View> {
        let mut fresh = self.law.create_observer(&self.model);
        let mut steps = Vec::with_capacity(self.steps.len());
        for (i, rec) in self.steps.iter().enumerate() {
            let prev = if i == 0 { None } else { Some(&self.states[i - 1]) };
            let seen = observe_step::<L>(&mut fresh, rec.tick, prev, &self.states[i], &self.raw_numeric[i], &rec.inputs_applied)?;
            let mut symbols = seen.symbols;
            let fatal_here = self.committed_fatal.filter(|_| i == self.steps.len() - 1);
            if let Some(f) = fatal_here {
                if !symbols.iter().any(|s| s == numeric_symbol(f)) {
                    symbols.push(numeric_symbol(f).to_string());
                }
            }
            steps.push(StepRecord {
                descriptors: seen.descriptors,
                quality: if fatal_here.is_some() { Quality::Invalid } else { seen.quality },
                symbols,
                ..rec.clone()
            });
        }
        Ok(View { steps, fin: clean_finish(fresh.finish())? })
    }

    fn live_view(&mut self) -> Result<View> {
        if self.status != SimStatus::Ready {
            // The run has ended: the live observer is asked, once.
            if self.live_finish.is_none() {
                self.live_finish = Some(clean_finish(self.observer.finish())?);
            }
            Ok(View { steps: self.steps.clone(), fin: self.live_finish.clone().unwrap() })
        } else {
            // Still running: a fresh observer answers, so the live one is not disturbed.
            Ok(View { steps: self.steps.clone(), fin: self.reobserve()?.fin })
        }
    }

    /// The RunResult for the manifest as given. `complete` only when every tick was taken.
    /// Can be called at any time.
    pub fn finish(&mut self) -> Result<RunResult> {
        let view = self.live_view()?;
        let (status, reason) = if self.status == SimStatus::Invalid {
            ("invalid", self.reason.clone())
        } else if self.tick == self.max_ticks {
            ("complete", String::new())
        } else {
            ("incomplete", format!("stopped at tick {} of {}", self.tick, self.max_ticks))
        };
        self.build(status, reason, view)
    }

    fn build(&self, status: &'static str, reason: String, view: View) -> Result<RunResult> {
        let md = model_digest(&self.manifest)?;
        let run_id = format!("r-{}", &md["sha256:".len().."sha256:".len() + 16]);
        let opt_str = |s: &Option<String>| s.as_ref().map(|s| Value::str(s.clone())).unwrap_or(Value::Null);
        let mut trace = Vec::new();
        let mut observations = Vec::new();
        let mut events: Vec<Value> = Vec::new();
        let mut annotations: Vec<Value> = Vec::new();
        let emit = |events: &mut Vec<Value>, tick: u32, event: &str, quality: &str| {
            let seq = events.len() as i64;
            events.push(Value::obj(vec![
                ("schema", Value::str(SCHEMA_EVENT)),
                ("run", Value::str(run_id.clone())),
                ("tick", Value::int(tick as i64)),
                ("seq", Value::int(seq)),
                ("instance", Value::str(INSTANCE)),
                ("event", Value::str(event)),
                ("quality", Value::str(quality)),
            ]));
        };
        let annotate = |annotations: &mut Vec<Value>, tick: u32, label: &str| {
            let seq = annotations.len() as i64;
            annotations.push(Value::obj(vec![
                ("schema", Value::str(SCHEMA_ANNOTATION)),
                ("run", Value::str(run_id.clone())),
                ("tick", Value::int(tick as i64)),
                ("seq", Value::int(seq)),
                ("instance", Value::str(INSTANCE)),
                ("label", Value::str(label)),
            ]));
        };
        let trace_record = |rec: &StepRecord| {
            Value::obj(vec![
                ("schema", Value::str(SCHEMA_TRACE)),
                ("runId", Value::str(run_id.clone())),
                ("tick", Value::int(rec.tick as i64)),
                ("state", rec.state.clone().unwrap_or(Value::Null)),
                ("stateDigest", opt_str(&rec.state_digest)),
                ("numericEvents", Value::Arr(rec.numeric_events.clone())),
                ("inputsApplied", Value::Arr(rec.inputs_applied.clone())),
            ])
        };
        emit(&mut events, 0, SYM_RUN_BEGIN, "valid");
        for rec in &view.steps {
            trace.push(trace_record(rec));
            observations.push(Value::obj(vec![
                ("schema", Value::str(SCHEMA_OBSERVATION)),
                ("runId", Value::str(run_id.clone())),
                ("sequence", Value::int(rec.tick as i64)),
                ("tick", Value::int(rec.tick as i64)),
                ("modelDigest", Value::str(md.clone())),
                ("instanceId", Value::str(INSTANCE)),
                ("stateDigest", opt_str(&rec.state_digest)),
                ("descriptors", rec.descriptors.clone()),
                ("quality", Value::str(rec.quality.as_str())),
            ]));
            for s in &rec.symbols {
                emit(&mut events, rec.tick, s, rec.quality.as_str());
            }
            for label in &rec.labels {
                annotate(&mut annotations, rec.tick, label);
            }
        }
        let last_tick = self.tick;
        // Closing symbols summarize the whole run.
        let close_quality = if status == "invalid" { "invalid" } else { "valid" };
        if let Some(rejected) = &self.rejected {
            trace.push(trace_record(rejected));
            for s in &rejected.symbols {
                emit(&mut events, rejected.tick, s, "invalid");
            }
            for label in &rejected.labels {
                annotate(&mut annotations, rejected.tick, label);
            }
        }
        for s in &view.fin.symbols {
            emit(&mut events, last_tick, s, close_quality);
        }
        emit(&mut events, self.rejected.as_ref().map(|r| r.tick).unwrap_or(last_tick), SYM_RUN_END, close_quality);

        let observation_text = to_jsonl(&observations)?;
        if utf16_len(&observation_text) > MAX_EXPORT_BYTES {
            return fail(code::EXPORT_SIZE, format!("the observations of this run are larger than {} bytes", MAX_EXPORT_BYTES));
        }
        let digests = Digests {
            trace: digest_text(&to_jsonl(&trace)?),
            observations: digest_text(&observation_text),
            events: digest_text(&to_jsonl(&events)?),
            annotations: digest_text(&to_jsonl(&annotations)?),
            final_state: self.law.state_digest(&self.state)?,
        };
        Ok(RunResult {
            status,
            reason,
            run_id,
            model_digest: md,
            manifest: self.manifest.clone(),
            inputs: self.inputs.clone(),
            ticks: self.tick,
            trace,
            observations,
            events,
            annotations,
            digests,
            metrics: view.fin.metrics,
            validity: view.fin.validity,
        })
    }
}

/// Step a Sim until it stops being `ready` and return its RunResult.
pub fn run_sim<L: Law>(sim: &mut Sim<'_, L>) -> Result<RunResult> {
    while sim.status == SimStatus::Ready {
        sim.step()?;
    }
    sim.finish()
}

/// Run a checked manifest to its last tick.
pub fn run_checked<L: Law>(law: &L, checked: Checked<L::Model>) -> Result<RunResult> {
    let mut sim = Sim::new(law, checked)?;
    run_sim(&mut sim)
}
