//! E1, the dissipative law (`scm.e1.dissipative` 0.1.0): parameters, start and derivative, written
//! from docs/LAWS.md, sections 6 and 8. States only: the potential and the measures of section 11
//! are not built here (see flow.rs).

use crate::flow::{dt_of, seed_of, seeded_weights, site_and_value, triples_of, Flow, Params, SITES};
use scm_model::error::{code, fail, Result};
use scm_model::manifest::{InputKind, LawSpec};
use scm_model::prng::Rng;
use scm_model::topology::TopologySet;
use scm_model::Value;

#[derive(Debug, Clone, Copy)]
pub struct E1Law;

/// What `prepare` freezes for a run of E1.
#[derive(Debug, Clone, PartialEq)]
pub struct E1Model {
    pub alpha: f64,
    pub beta: f64,
    pub gamma: f64,
    pub dt: f64,
    /// True when pairTopology is k7.
    pub pair: bool,
    pub triples: Vec<[usize; 3]>,
    pub weights: Vec<f64>,
    pub start: [f64; SITES],
}

const KEYS: [&str; 11] = [
    "alpha", "beta", "gamma", "pairTopology", "tripleTopology", "tripleSeed", "weightMode", "initMode", "initBits", "initAmplitude", "initJitter",
];
const INPUTS: [InputKind; 2] = [InputKind { kind: "drive", fields: &["site", "value"] }, InputKind { kind: "perturb", fields: &["site", "delta"] }];

impl LawSpec for E1Law {
    type Model = E1Model;
    fn id(&self) -> &'static str {
        "scm.e1.dissipative"
    }
    fn version(&self) -> &'static str {
        "0.1.0"
    }
    fn numeric_mode(&self) -> &'static str {
        "f64-reference"
    }
    fn feature_schema(&self) -> &'static str {
        "scm/features/e1/0.1"
    }
    fn input_kinds(&self) -> &'static [InputKind] {
        &INPUTS
    }
    fn prepare(&self, manifest: &Value, topo: &TopologySet) -> Result<E1Model> {
        let p = Params::of(manifest);
        p.only(&KEYS)?;
        let alpha = p.number("alpha", 0.01, 4.0, 1.0)?;
        let beta = p.number("beta", 0.0, 2.0, 0.0)?;
        let gamma = p.number("gamma", -2.0, 2.0, 0.3)?;
        let weight_mode = p.choice("weightMode", &["seeded-balanced", "all-plus", "all-minus"], "seeded-balanced")?;
        let init_mode = p.choice("initMode", &["seeded", "bits"], "seeded")?;
        let bits = p.bits("initBits", "1101000")?;
        let amplitude = p.number("initAmplitude", 0.0, 2.0, 0.5)?;
        let jitter = p.number("initJitter", 0.0, 0.5, 0.0)?;
        if topo.triple.is_none() && gamma != 0.0 {
            return fail(code::PARAM, "gamma must be 0 when tripleTopology is none");
        }
        if topo.pair.is_none() && beta != 0.0 {
            return fail(code::PARAM, "beta must be 0 when pairTopology is none");
        }
        if init_mode == "seeded" && jitter != 0.0 {
            return fail(code::PARAM, "initJitter must be 0 with the seeded start");
        }
        let seed = seed_of(manifest)?;
        let triples = triples_of(topo);
        let weights = seeded_weights(seed, triples.len(), weight_mode);
        let mut r = Rng::new(seed).fork("init");
        let mut start = [0.0; SITES];
        for i in 0..SITES {
            if init_mode == "seeded" {
                start[i] = r.range(-amplitude, amplitude);
            } else {
                start[i] = amplitude * (2.0 * bits[i] - 1.0);
                if jitter > 0.0 {
                    start[i] += r.range(-jitter, jitter);
                }
            }
        }
        Ok(E1Model { alpha, beta, gamma, dt: dt_of(manifest)?, pair: topo.pair.is_some(), triples, weights, start })
    }
    fn validate_input(&self, _model: &E1Model, event: &Value) -> Result<()> {
        match event.get("kind").and_then(Value::as_str) {
            Some("drive") => site_and_value(event, "value", 2.0).map(|_| ()),
            Some("perturb") => site_and_value(event, "delta", 2.0).map(|_| ()),
            _ => fail(code::INPUT, "unknown kind"),
        }
    }
}

/// The derivative, in the order docs/LAWS.md, section 8, computes it.
pub fn e1_derivative(m: &E1Model, x: &[f64; SITES], u: &[f64; SITES]) -> [f64; SITES] {
    let mut out = [0.0; SITES];
    for i in 0..SITES {
        out[i] = m.alpha * x[i] * (1.0 - x[i] * x[i]) + u[i];
    }
    if m.pair {
        for i in 0..SITES {
            let mut s = 0.0;
            for j in 0..SITES {
                if j != i {
                    s = s + (x[i] - x[j]);
                }
            }
            out[i] = out[i] - m.beta * s;
        }
    }
    for (k, t) in m.triples.iter().enumerate() {
        let g = m.gamma * m.weights[k];
        let [a, b, c] = *t;
        out[a] = out[a] + g * x[b] * x[c];
        out[b] = out[b] + g * x[a] * x[c];
        out[c] = out[c] + g * x[a] * x[b];
    }
    out
}

impl Flow for E1Law {
    const STATE_KEY: &'static str = "x";
    const STATE_SCHEMA: &'static str = "scm/state/real7/0.1";
    fn dt(model: &E1Model) -> f64 {
        model.dt
    }
    fn start(model: &E1Model) -> [f64; SITES] {
        model.start
    }
    fn derivative(model: &E1Model, y: &[f64; SITES], u: &[f64; SITES]) -> [f64; SITES] {
        e1_derivative(model, y, u)
    }
}
