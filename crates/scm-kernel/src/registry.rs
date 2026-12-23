//! The fixed list of laws. Only a law listed here can be named by a manifest; a manifest never
//! names code to load.
//!
//! Built in this crate: the exact fold E0 (a whole run, five digests), and the two continuous laws
//! E1 and E2 as far as their STATES (flow.rs). A manifest of E1 or E2 is validated completely, with
//! the law's own parameter and input checks. A whole run of one (`run_manifest`) still ends in
//! E_NOT_IMPLEMENTED, because the law's observer is not built here; `run_states` steps it and
//! gives every state.

use crate::e0::E0Law;
use crate::e1::E1Law;
use crate::e2::E2Law;
use crate::flow::StatesRun;
use crate::run::{run_checked, RunResult, DIGEST_NAMES};
use scm_model::error::{code, fail, Result};
use scm_model::manifest::{check_shape, check_with_law, Checked, LawSpec};
use scm_model::Value;

pub const LAW_E0: &str = "scm.e0.fano-fold";
pub const LAW_E1: &str = "scm.e1.dissipative";
pub const LAW_E2: &str = "scm.e2.phase";

/// An entry of the list.
#[derive(Debug, Clone, Copy)]
pub enum LawEntry {
    E0(E0Law),
    E1(E1Law),
    E2(E2Law),
}

/// Find a law by id; the version must match exactly. E_UNKNOWN_LAW otherwise.
pub fn get_law(id: &str, version: &str) -> Result<LawEntry> {
    let (entry, have) = match id {
        LAW_E0 => (LawEntry::E0(E0Law), "0.1.0"),
        LAW_E1 => (LawEntry::E1(E1Law), "0.1.0"),
        LAW_E2 => (LawEntry::E2(E2Law), "0.1.0"),
        _ => return fail(code::UNKNOWN_LAW, format!("no law with id {}", id)),
    };
    if have != version {
        return fail(code::UNKNOWN_LAW, format!("law {} has version {}, not {}", id, have, version));
    }
    Ok(entry)
}

/// A manifest and inputs that passed every check, with the law that will run them.
#[derive(Debug, Clone)]
pub enum Validated {
    E0(Checked<<E0Law as LawSpec>::Model>),
    E1(Checked<<E1Law as LawSpec>::Model>),
    E2(Checked<<E2Law as LawSpec>::Model>),
}

impl Validated {
    pub fn manifest(&self) -> &Value {
        match self {
            Validated::E0(c) => &c.manifest,
            Validated::E1(c) => &c.manifest,
            Validated::E2(c) => &c.manifest,
        }
    }
    pub fn inputs(&self) -> &Value {
        match self {
            Validated::E0(c) => &c.inputs,
            Validated::E1(c) => &c.inputs,
            Validated::E2(c) => &c.inputs,
        }
    }
    pub fn law_id(&self) -> &'static str {
        match self {
            Validated::E0(_) => LAW_E0,
            Validated::E1(_) => LAW_E1,
            Validated::E2(_) => LAW_E2,
        }
    }
}

/// Check a manifest (and its inputs) completely. Nothing has run when this fails.
/// `inputs` None (or JSON null) means the empty input file.
pub fn validate_manifest(manifest: &Value, inputs: Option<&Value>) -> Result<Validated> {
    check_shape(manifest)?;
    let text = |k: &str| manifest.get(k).and_then(Value::as_str).unwrap_or("");
    match get_law(text("lawId"), text("lawVersion"))? {
        LawEntry::E0(law) => Ok(Validated::E0(check_with_law(&law, manifest, inputs)?)),
        LawEntry::E1(law) => Ok(Validated::E1(check_with_law(&law, manifest, inputs)?)),
        LawEntry::E2(law) => Ok(Validated::E2(check_with_law(&law, manifest, inputs)?)),
    }
}

/// Step a validated manifest of a continuous law to its last tick and keep every state. The exact
/// law is run whole by `run_validated`, not here.
pub fn run_states(validated: Validated) -> Result<StatesRun> {
    match validated {
        Validated::E0(_) => fail(code::NOT_IMPLEMENTED, "states are for the continuous laws; the exact law is run whole (run)"),
        Validated::E1(checked) => crate::flow::run_states(&E1Law, checked),
        Validated::E2(checked) => crate::flow::run_states(&E2Law, checked),
    }
}

/// Run something that was validated, to its last tick.
pub fn run_validated(validated: Validated) -> Result<RunResult> {
    match validated {
        Validated::E0(checked) => run_checked(&E0Law, checked),
        other => fail(
            code::NOT_IMPLEMENTED,
            format!("the observer of law {} is not built in the Rust core: it gives states only (scm-rs states); the JavaScript kernel makes the run folder", other.law_id()),
        ),
    }
}

/// Validate, then run a manifest to its last tick.
pub fn run_manifest(manifest: &Value, inputs: Option<&Value>) -> Result<RunResult> {
    run_validated(validate_manifest(manifest, inputs)?)
}

/// One difference found by a verification.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mismatch {
    pub artifact: String,
    pub expected: String,
    pub actual: String,
}

/// The answer of `replay_verify`.
#[derive(Debug, Clone)]
pub struct Replay {
    pub ok: bool,
    pub mismatches: Vec<Mismatch>,
    pub result: RunResult,
}

/// Exact rerun check: run manifest + inputs again and compare digests with the ones given.
/// `expected` is an object with any of `trace`, `observations`, `events`, `annotations`,
/// `finalState`; only the ones named are compared, and at least one must be named.
pub fn replay_verify(manifest: &Value, inputs: Option<&Value>, expected: &Value) -> Result<Replay> {
    let result = run_manifest(manifest, inputs)?;
    let mut mismatches = Vec::new();
    let mut compared = 0;
    for name in DIGEST_NAMES {
        let want = match expected.get(name) {
            None | Some(Value::Null) => continue,
            Some(v) => v.as_str().map(str::to_string).unwrap_or_else(|| format!("(not text: {})", v.kind())),
        };
        compared += 1;
        let actual = result.digests.get(name).unwrap();
        if want != actual {
            mismatches.push(Mismatch { artifact: name.to_string(), expected: want, actual: actual.to_string() });
        }
    }
    if compared == 0 {
        mismatches.push(Mismatch { artifact: "none".into(), expected: "at least one digest to compare".into(), actual: "nothing was given".into() });
    }
    Ok(Replay { ok: mismatches.is_empty(), mismatches, result })
}
