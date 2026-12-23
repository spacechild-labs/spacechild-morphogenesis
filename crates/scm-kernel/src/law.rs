//! The Law interface: what the run loop needs from a law, and nothing else.
//!
//! It mirrors `Law` of docs/CONTRACTS.md, section 6.1, with the additions the plan calls Law v2 that
//! concern a kernel: how time runs (`time`), the state's kind and schema, and the symbol prefix.
//! The picture side of Law v2 (glyph, layout, ports, controls) is not here: this crate draws nothing.
//!
//! The checking half of a law (`LawSpec`: id, version, numeric mode, input kinds, `prepare`,
//! `validate_input`) lives in scm-model, because manifest validation needs it.

use scm_model::error::Result;
use scm_model::manifest::LawSpec;
use scm_model::Value;

/// How a law counts time.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum TimeKind {
    /// Whole ticks; a manifest with `dt` is refused.
    Ticks,
    /// A fixed step `dt` inside the given bounds.
    Dt { min: f64, max: f64 },
}

/// Why a step ended a run.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fatal {
    Overflow,
    NonFinite,
}

impl Fatal {
    pub fn as_str(self) -> &'static str {
        match self {
            Fatal::Overflow => "overflow",
            Fatal::NonFinite => "non-finite",
        }
    }
}

/// Something numerical a step reports. Never clipped silently.
#[derive(Debug, Clone, PartialEq)]
pub struct NumericEvent {
    pub kind: String,
    pub site: Option<i64>,
    pub value: Option<f64>,
    pub detail: String,
}

/// The four qualities of an observation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Quality {
    Valid,
    Ambiguous,
    Unstable,
    Invalid,
}

impl Quality {
    pub fn as_str(self) -> &'static str {
        match self {
            Quality::Valid => "valid",
            Quality::Ambiguous => "ambiguous",
            Quality::Unstable => "unstable",
            Quality::Invalid => "invalid",
        }
    }
}

/// What one step gives back. The law never changes the state it was handed.
#[derive(Debug, Clone)]
pub struct StepOut<S> {
    pub state: S,
    pub numeric_events: Vec<NumericEvent>,
    pub fatal: Option<Fatal>,
}

/// What an observer says about one committed state.
#[derive(Debug, Clone)]
pub struct Observed {
    /// A JSON object. A measure that is not valid at this tick is null, never a guess.
    pub descriptors: Value,
    pub quality: Quality,
    pub symbols: Vec<String>,
}

/// An observer's closing answer.
#[derive(Debug, Clone)]
pub struct Finished {
    pub metrics: Value,
    pub validity: Value,
    pub symbols: Vec<String>,
}

/// Reads states and the effects of inputs. It must never put an operation label, a parameter
/// value, a seed or a manifest field into a symbol.
pub trait Observer<S> {
    fn observe(&mut self, tick: u32, prev: Option<&S>, state: &S, numeric_events: &[NumericEvent], inputs: &[Value]) -> Result<Observed>;
    fn finish(&mut self) -> Finished;
}

/// A law that can run.
pub trait Law: LawSpec {
    type State: Clone;
    type Observer: Observer<Self::State>;

    /// `bits7`, `real7` or `phase7`.
    fn state_kind(&self) -> &'static str;
    /// The schema id inside the state digest.
    fn state_schema(&self) -> &'static str;
    fn time(&self) -> TimeKind;
    /// Every observed symbol of the law starts with this.
    fn symbol_prefix(&self) -> &'static str;
    /// The annotation label of a tick with no input, if the law has one.
    fn idle_label(&self) -> Option<&'static str>;

    fn init(&self, model: &Self::Model) -> Self::State;
    /// One step, tick -> tick + 1. `events` are the input events of this tick, in order.
    fn step(&self, model: &Self::Model, state: &Self::State, events: &[Value], tick: u32) -> Result<StepOut<Self::State>>;
    fn serialize_state(&self, state: &Self::State) -> Result<Value>;
    fn parse_state(&self, value: &Value) -> Result<Self::State>;
    fn state_digest(&self, state: &Self::State) -> Result<String>;
    /// Seven numbers for a renderer.
    fn site_values(&self, state: &Self::State) -> Vec<f64>;
    fn distance(&self, a: &Self::State, b: &Self::State) -> f64;
    fn site_diff(&self, a: &Self::State, b: &Self::State) -> Vec<f64>;
    /// The annotation label of an input event.
    fn label_input(&self, event: &Value) -> String;
    fn create_observer(&self, model: &Self::Model) -> Self::Observer;
}
