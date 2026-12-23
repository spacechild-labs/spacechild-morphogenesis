//! The fixed list of laws. Only a law listed here can be named by a manifest; a manifest never
//! names code to load.
//!
//! Built in this crate: the exact fold E0. Known by id but NOT built here: the two continuous laws
//! E1 and E2. For those, every refusal that comes before the law's own parameter check is the same
//! as in the JavaScript kernel (including the held-out seeds, E_HELD_OUT_SEED); a manifest that
//! passes all of them ends in E_NOT_IMPLEMENTED. So nothing continuous can run here.

use crate::e0::E0Law;
use crate::run::{run_checked, RunResult, DIGEST_NAMES};
use scm_model::error::{code, fail, Result};
use scm_model::manifest::{check_shape, check_with_law, Checked, InputKind, LawSpec};
use scm_model::topology::TopologySet;
use scm_model::Value;

pub const LAW_E0: &str = "scm.e0.fano-fold";
pub const LAW_E1: &str = "scm.e1.dissipative";
pub const LAW_E2: &str = "scm.e2.phase";

/// A law the list knows by id and version but that this crate does not build.
#[derive(Debug, Clone, Copy)]
pub struct UnbuiltLaw {
    id: &'static str,
    feature_schema: &'static str,
}

impl LawSpec for UnbuiltLaw {
    type Model = ();
    fn id(&self) -> &'static str {
        self.id
    }
    fn version(&self) -> &'static str {
        "0.1.0"
    }
    fn numeric_mode(&self) -> &'static str {
        "f64-reference"
    }
    fn feature_schema(&self) -> &'static str {
        self.feature_schema
    }
    fn input_kinds(&self) -> &'static [InputKind] {
        &[]
    }
    fn prepare(&self, _manifest: &Value, _topo: &TopologySet) -> Result<()> {
        fail(code::NOT_IMPLEMENTED, format!("law {} is not built in the Rust core; the JavaScript kernel runs it", self.id))
    }
    fn validate_input(&self, _model: &(), _event: &Value) -> Result<()> {
        fail(code::NOT_IMPLEMENTED, format!("law {} is not built in the Rust core", self.id))
    }
}

/// An entry of the list.
#[derive(Debug, Clone, Copy)]
pub enum LawEntry {
    E0(E0Law),
    Unbuilt(UnbuiltLaw),
}

/// Find a law by id; the version must match exactly. E_UNKNOWN_LAW otherwise.
pub fn get_law(id: &str, version: &str) -> Result<LawEntry> {
    let (entry, have) = match id {
        LAW_E0 => (LawEntry::E0(E0Law), "0.1.0"),
        LAW_E1 => (LawEntry::Unbuilt(UnbuiltLaw { id: LAW_E1, feature_schema: "scm/features/e1/0.1" }), "0.1.0"),
        LAW_E2 => (LawEntry::Unbuilt(UnbuiltLaw { id: LAW_E2, feature_schema: "scm/features/e2/0.1" }), "0.1.0"),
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
}

impl Validated {
    pub fn manifest(&self) -> &Value {
        match self {
            Validated::E0(c) => &c.manifest,
        }
    }
    pub fn inputs(&self) -> &Value {
        match self {
            Validated::E0(c) => &c.inputs,
        }
    }
    pub fn law_id(&self) -> &'static str {
        match self {
            Validated::E0(_) => LAW_E0,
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
        LawEntry::Unbuilt(law) => {
            check_with_law(&law, manifest, inputs)?;
            fail(code::NOT_IMPLEMENTED, format!("law {} is not built in the Rust core", law.id()))
        }
    }
}

/// Run something that was validated, to its last tick.
pub fn run_validated(validated: Validated) -> Result<RunResult> {
    match validated {
        Validated::E0(checked) => run_checked(&E0Law, checked),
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
