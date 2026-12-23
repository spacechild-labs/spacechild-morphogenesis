//! E2, the phase law (`scm.e2.phase` 0.1.0): parameters, start, frequencies and derivative, written
//! from docs/LAWS.md, sections 6 and 9. The sine is the fixed polynomial `dsin`. Phases are kept
//! unwrapped. States only: the measures of section 11 are not built here (see flow.rs).

use crate::flow::{dt_of, seed_of, seeded_weights, site_and_value, triples_of, Flow, Params, SITES};
use scm_model::detmath::{dsin, PI};
use scm_model::error::{code, fail, Result};
use scm_model::manifest::{InputKind, LawSpec};
use scm_model::prng::Rng;
use scm_model::topology::TopologySet;
use scm_model::Value;

#[derive(Debug, Clone, Copy)]
pub struct E2Law;

/// What `prepare` freezes for a run of E2.
#[derive(Debug, Clone, PartialEq)]
pub struct E2Model {
    pub k2: f64,
    pub k3: f64,
    /// The offset inside every triple sine, with the mirror sign already on it.
    pub delta: f64,
    pub dt: f64,
    /// True when pairTopology is k7.
    pub pair: bool,
    pub triples: Vec<[usize; 3]>,
    pub weights: Vec<f64>,
    pub omega: [f64; SITES],
    pub start: [f64; SITES],
}

const KEYS: [&str; 16] = [
    "K2", "K3", "pairTopology", "tripleTopology", "tripleSeed", "weightMode", "omegaMode", "omegaSpread", "deltaMode", "delta", "normalization",
    "initMode", "initBits", "initJitter", "initShift", "mirror",
];
const INPUTS: [InputKind; 2] = [InputKind { kind: "drive", fields: &["site", "value"] }, InputKind { kind: "perturb", fields: &["site", "delta"] }];

impl LawSpec for E2Law {
    type Model = E2Model;
    fn id(&self) -> &'static str {
        "scm.e2.phase"
    }
    fn version(&self) -> &'static str {
        "0.1.0"
    }
    fn numeric_mode(&self) -> &'static str {
        "f64-reference"
    }
    fn feature_schema(&self) -> &'static str {
        "scm/features/e2/0.1"
    }
    fn input_kinds(&self) -> &'static [InputKind] {
        &INPUTS
    }
    fn prepare(&self, manifest: &Value, topo: &TopologySet) -> Result<E2Model> {
        let p = Params::of(manifest);
        p.only(&KEYS)?;
        let k2 = p.number("K2", -2.0, 2.0, 0.0)?;
        let k3 = p.number("K3", -2.0, 2.0, 0.3)?;
        let weight_mode = p.choice("weightMode", &["seeded-balanced", "all-plus", "all-minus"], "seeded-balanced")?;
        let omega_mode = p.choice("omegaMode", &["seeded", "zero"], "seeded")?;
        let spread = p.number("omegaSpread", 0.0, 4.0, 1.0)?;
        let delta_mode = p.choice("deltaMode", &["zero", "uniform"], "zero")?;
        let delta = p.number("delta", -PI, PI, 0.0)?;
        p.choice("normalization", &["none"], "none")?;
        let init_mode = p.choice("initMode", &["seeded", "bits", "zero"], "seeded")?;
        let bits = p.bits("initBits", "1101000")?;
        let jitter = p.number("initJitter", 0.0, 0.5, 0.0)?;
        let shift = p.number("initShift", -PI, PI, 0.0)?;
        let mirror = p.boolean("mirror", false)?;
        if topo.triple.is_none() && k3 != 0.0 {
            return fail(code::PARAM, "K3 must be 0 when tripleTopology is none");
        }
        if topo.pair.is_none() && k2 != 0.0 {
            return fail(code::PARAM, "K2 must be 0 when pairTopology is none");
        }
        if delta_mode == "zero" && delta != 0.0 {
            return fail(code::PARAM, "delta must be 0 when deltaMode is zero");
        }
        if init_mode == "seeded" && jitter != 0.0 {
            return fail(code::PARAM, "initJitter must be 0 with the seeded start");
        }
        let seed = seed_of(manifest)?;
        let sign = if mirror { -1.0 } else { 1.0 };
        let triples = triples_of(topo);
        let weights = seeded_weights(seed, triples.len(), weight_mode);
        let root = Rng::new(seed);
        let mut r = root.fork("init");
        let mut start = [0.0; SITES];
        for i in 0..SITES {
            let mut v = match init_mode {
                "seeded" => r.range(-PI, PI),
                "bits" => PI * bits[i],
                _ => 0.0,
            };
            if init_mode != "seeded" && jitter > 0.0 {
                v += r.range(-jitter, jitter);
            }
            start[i] = sign * v + shift;
        }
        let mut ro = root.fork("omega");
        let mut omega = [0.0; SITES];
        if omega_mode == "seeded" {
            for w in omega.iter_mut() {
                *w = sign * ro.range(-spread, spread);
            }
        }
        let delta = if delta_mode == "uniform" { sign * delta } else { 0.0 };
        Ok(E2Model { k2, k3, delta, dt: dt_of(manifest)?, pair: topo.pair.is_some(), triples, weights, omega, start })
    }
    fn validate_input(&self, _model: &E2Model, event: &Value) -> Result<()> {
        match event.get("kind").and_then(Value::as_str) {
            Some("drive") => site_and_value(event, "value", 2.0).map(|_| ()),
            Some("perturb") => site_and_value(event, "delta", PI).map(|_| ()),
            _ => fail(code::INPUT, "unknown kind"),
        }
    }
}

/// The derivative, in the order docs/LAWS.md, section 9, computes it.
pub fn e2_derivative(m: &E2Model, theta: &[f64; SITES], u: &[f64; SITES]) -> [f64; SITES] {
    let mut out = [0.0; SITES];
    for i in 0..SITES {
        out[i] = m.omega[i] + u[i];
    }
    if m.pair && m.k2 != 0.0 {
        for i in 0..SITES {
            let mut s = 0.0;
            for j in 0..SITES {
                if j != i {
                    s = s + dsin(theta[j] - theta[i]);
                }
            }
            out[i] = out[i] + m.k2 * s;
        }
    }
    if m.k3 != 0.0 {
        for (k, t) in m.triples.iter().enumerate() {
            let g = m.k3 * m.weights[k];
            let [p, q, r] = *t;
            let (a, b, c) = (theta[p], theta[q], theta[r]);
            out[p] = out[p] + g * dsin(b + c - 2.0 * a - m.delta);
            out[q] = out[q] + g * dsin(a + c - 2.0 * b - m.delta);
            out[r] = out[r] + g * dsin(a + b - 2.0 * c - m.delta);
        }
    }
    out
}

impl Flow for E2Law {
    const STATE_KEY: &'static str = "theta";
    const STATE_SCHEMA: &'static str = "scm/state/phase7/0.1";
    fn dt(model: &E2Model) -> f64 {
        model.dt
    }
    fn start(model: &E2Model) -> [f64; SITES] {
        model.start
    }
    fn derivative(model: &E2Model, y: &[f64; SITES], u: &[f64; SITES]) -> [f64; SITES] {
        e2_derivative(model, y, u)
    }
}
