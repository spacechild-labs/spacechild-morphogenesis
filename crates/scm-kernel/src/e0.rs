//! E0: seven binary sites and the one reversible fold. Bit-exact, whole numbers only.
//!
//!   T(a,b;c):  b_c <- b_c XOR (b_a AND b_b),  every other site unchanged,
//!              where {a,b,c} is a line and c is the chosen target.
//!
//! The fold is DESIGNED: a hand-chosen controlled toggle (a Toffoli gate placed on a line) used as
//! a calibration. Nothing here is a discovery. Specification and proof: docs/FOLD.md.
//! Contract: docs/CONTRACTS.md, sections 2.1 and 4.
//!
//! A state is a whole number 0..127. Site i is bit i-1. The 7-character text lists site 1 first.
//!
//! Two doors. The typed one (`fold`, `fold_line`, `apply_op`) takes whole numbers. The untrusted
//! one (`fold_value`, `fold_line_value`, `apply_op_value`) takes JSON values and refuses in the
//! contract's order, with the contract's codes; the oracle's invalid-case file is checked through it.

use crate::law::{Finished, Law, NumericEvent, Observed, Observer, Quality, StepOut, TimeKind};
use scm_model::digest::digest_of;
use scm_model::error::{code, fail, Result, ScmError};
use scm_model::manifest::{InputKind, LawSpec};
use scm_model::topology::{Topology, TopologySet, FANO_LINES};
use scm_model::Value;
use std::collections::BTreeSet;
use std::sync::OnceLock;

pub const LAW_ID: &str = "scm.e0.fano-fold";
pub const LAW_VERSION: &str = "0.1.0";
pub const SCHEMA_STATE: &str = "scm/state/e0/0.1";
pub const SCHEMA_FEATURES: &str = "scm/features/e0/0.1";
pub const SYM_STATE_PREFIX: &str = "scm.fano.e0.state.b";
pub const SYM_SET_PREFIX: &str = "scm.fano.e0.transition.set.s";
pub const SYM_CLEAR_PREFIX: &str = "scm.fano.e0.transition.clear.s";
pub const SYM_NONE: &str = "scm.fano.e0.transition.none";
pub const LABEL_OP_PREFIX: &str = "scm.label.e0.op.t-";
pub const LABEL_IDLE: &str = "scm.label.e0.idle";

const SITES: i64 = 7;
const STATE_MAX: i64 = 127;

/// A state: 0..127.
pub type State = u8;

fn bit(site: u8) -> u8 {
    1 << (site - 1)
}

fn line_mask(line: &[u8; 3]) -> u8 {
    bit(line[0]) | bit(line[1]) | bit(line[2])
}

// ---------------------------------------------------------------- checks

/// Check (1) of every operation: the state is a whole number 0..127, else E_STATE_RANGE.
pub fn check_state(state: i64) -> Result<State> {
    if (0..=STATE_MAX).contains(&state) {
        Ok(state as State)
    } else {
        fail(code::STATE_RANGE, "a state must be a whole number from 0 to 127")
    }
}

/// Check (1) for an untrusted value: text, null, a boolean or a fraction is also E_STATE_RANGE.
pub fn check_state_value(state: &Value) -> Result<State> {
    match state.as_whole() {
        Some(s) => check_state(s),
        None => fail(code::STATE_RANGE, "a state must be a whole number from 0 to 127"),
    }
}

/// Checks (3) and (4) for three sites: each 1..7, else E_SITE_RANGE; all different, else E_OP_DUPLICATE_SITE.
pub fn check_sites(a: i64, b: i64, c: i64) -> Result<(u8, u8, u8)> {
    if ![a, b, c].iter().all(|s| (1..=SITES).contains(s)) {
        return fail(code::SITE_RANGE, "a, b and c must each be a site from 1 to 7");
    }
    if a == b || a == c || b == c {
        return fail(code::OP_DUPLICATE_SITE, "a, b and c must be three different sites");
    }
    Ok((a as u8, b as u8, c as u8))
}

/// Checks (2) to (4) for untrusted values: whole numbers, else E_OP_MALFORMED; then `check_sites`.
pub fn check_sites_value(a: Option<&Value>, b: Option<&Value>, c: Option<&Value>) -> Result<(u8, u8, u8)> {
    let whole = |v: Option<&Value>| v.and_then(Value::as_whole);
    match (whole(a), whole(b), whole(c)) {
        (Some(a), Some(b), Some(c)) => check_sites(a, b, c),
        _ => fail(code::OP_MALFORMED, "a, b and c must be whole numbers"),
    }
}

// ---------------------------------------------------------------- state text

/// `"1101000"` -> 11. Site 1 is the first character. E_STATE_RANGE if not 7 characters of 0/1.
pub fn bits_to_state(bits: &str) -> Result<State> {
    if bits.len() != 7 || !bits.bytes().all(|b| b == b'0' || b == b'1') {
        return fail(code::STATE_RANGE, "bits must be 7 characters, each 0 or 1, site 1 first");
    }
    Ok(bits.bytes().enumerate().fold(0u8, |s, (i, b)| if b == b'1' { s | (1 << i) } else { s }))
}

/// 11 -> `"1101000"`.
pub fn state_to_bits(state: State) -> String {
    (0..7).map(|i| if (state >> i) & 1 == 1 { '1' } else { '0' }).collect()
}

/// The state whose listed sites are 1 and all others 0. E_SITE_RANGE, E_OP_DUPLICATE_SITE.
pub fn state_from_ones(sites: &[i64]) -> Result<State> {
    let mut s = 0u8;
    for site in sites {
        if !(1..=SITES).contains(site) {
            return fail(code::SITE_RANGE, "a site must be from 1 to 7");
        }
        let m = bit(*site as u8);
        if s & m != 0 {
            return fail(code::OP_DUPLICATE_SITE, format!("site {} is listed twice", site));
        }
        s |= m;
    }
    Ok(s)
}

/// The sites that are 1, ascending.
pub fn ones_of(state: State) -> Vec<u8> {
    (1..=7).filter(|i| state & bit(*i) != 0).collect()
}

// ---------------------------------------------------------------- the fold

/// The fold itself, after every check has passed.
fn toggle(state: State, a: u8, b: u8, c: u8) -> State {
    let both = (state >> (a - 1)) & (state >> (b - 1)) & 1;
    state ^ (both << (c - 1))
}

fn not_a_line<T>(a: u8, b: u8, c: u8) -> Result<T> {
    let mut s = [a, b, c];
    s.sort();
    fail(code::OP_NOT_A_LINE, format!("sites {},{},{} are not a line", s[0], s[1], s[2]))
}

fn fold_checked(masks: &[u8], state: State, a: u8, b: u8, c: u8) -> Result<State> {
    if !masks.contains(&(bit(a) | bit(b) | bit(c))) {
        return not_a_line(a, b, c);
    }
    Ok(toggle(state, a, b, c))
}

fn reference_masks() -> [u8; 7] {
    let mut m = [0u8; 7];
    for (slot, line) in m.iter_mut().zip(FANO_LINES.iter()) {
        *slot = line_mask(line);
    }
    m
}

/// The lines of a topology the fold can run on: 7 points and triples. E_TOPOLOGY otherwise.
pub fn lines_of(topology: &Topology) -> Result<Vec<[u8; 3]>> {
    if topology.n != 7 || topology.arity != 3 {
        return fail(code::TOPOLOGY, "the fold needs a topology of 7 points and triples");
    }
    Ok(topology.edges.iter().map(|e| [e[0] as u8, e[1] as u8, e[2] as u8]).collect())
}

/// T(a,b;c) on a state, on the reference seven lines. a and b may be given in either order.
/// Refused in this order: (1) state, E_STATE_RANGE; (3) sites 1..7, E_SITE_RANGE; (4) all different,
/// E_OP_DUPLICATE_SITE; (5) {a,b,c} is a line, E_OP_NOT_A_LINE. (Check (2), "whole numbers", is the
/// type here; see `fold_value`.)
pub fn fold(state: i64, a: i64, b: i64, c: i64) -> Result<State> {
    let s = check_state(state)?;
    let (a, b, c) = check_sites(a, b, c)?;
    fold_checked(&reference_masks(), s, a, b, c)
}

/// The same on any topology of 7 points and triples (a shuffled control, for example).
pub fn fold_on(topology: &Topology, state: i64, a: i64, b: i64, c: i64) -> Result<State> {
    let s = check_state(state)?;
    let (a, b, c) = check_sites(a, b, c)?;
    let masks: Vec<u8> = lines_of(topology)?.iter().map(line_mask).collect();
    fold_checked(&masks, s, a, b, c)
}

/// `fold` for untrusted values, with check (2): a, b or c not a whole number is E_OP_MALFORMED.
pub fn fold_value(state: &Value, a: Option<&Value>, b: Option<&Value>, c: Option<&Value>) -> Result<State> {
    let s = check_state_value(state)?;
    let (a, b, c) = check_sites_value(a, b, c)?;
    fold_checked(&reference_masks(), s, a, b, c)
}

/// The fold named by a reference line and a target on it. Refused in this order: (1) state;
/// (3) line 0..6, E_LINE_RANGE; (4) target 1..7, E_SITE_RANGE; (5) target on the line,
/// E_OP_TARGET_NOT_ON_LINE.
pub fn fold_line(state: i64, line_index: i64, target: i64) -> Result<State> {
    let s = check_state(state)?;
    if !(0..=6).contains(&line_index) {
        return fail(code::LINE_RANGE, "a line index must be from 0 to 6");
    }
    if !(1..=SITES).contains(&target) {
        return fail(code::SITE_RANGE, "a target must be a site from 1 to 7");
    }
    let line = FANO_LINES[line_index as usize];
    let t = target as u8;
    if !line.contains(&t) {
        return fail(code::OP_TARGET_NOT_ON_LINE, format!("site {} is not on line {}", target, line_index));
    }
    let controls: Vec<u8> = line.iter().copied().filter(|p| *p != t).collect();
    Ok(toggle(s, controls[0], controls[1], t))
}

/// `fold_line` for untrusted values: line or target not a whole number is E_OP_MALFORMED (check 2).
pub fn fold_line_value(state: &Value, line_index: Option<&Value>, target: Option<&Value>) -> Result<State> {
    let s = check_state_value(state)?;
    match (line_index.and_then(Value::as_whole), target.and_then(Value::as_whole)) {
        (Some(l), Some(t)) => fold_line(s as i64, l, t),
        _ => fail(code::OP_MALFORMED, "line and target must be whole numbers"),
    }
}

// ---------------------------------------------------------------- the 21 operations

/// One directed operation: a line and the choice of target on it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Op {
    /// `line * 3 + position of the target inside the ascending line`.
    pub index: usize,
    /// `T(a,b;c)` with a < b.
    pub id: String,
    pub line: usize,
    pub a: u8,
    pub b: u8,
    pub target: u8,
    /// `scm.label.e0.op.t-a-b-c`.
    pub label: String,
}

fn build_ops(lines: &[[u8; 3]]) -> Vec<Op> {
    let mut ops = Vec::with_capacity(lines.len() * 3);
    for (li, line) in lines.iter().enumerate() {
        for pos in 0..3 {
            let target = line[pos];
            let controls: Vec<u8> = line.iter().copied().filter(|p| *p != target).collect();
            let (a, b) = (controls[0], controls[1]);
            ops.push(Op {
                index: li * 3 + pos,
                id: format!("T({},{};{})", a, b, target),
                line: li,
                a,
                b,
                target,
                label: format!("{}{}-{}-{}", LABEL_OP_PREFIX, a, b, target),
            });
        }
    }
    ops
}

/// The 21 reference operations, in index order.
pub fn ops() -> &'static [Op] {
    static OPS: OnceLock<Vec<Op>> = OnceLock::new();
    OPS.get_or_init(|| build_ops(&FANO_LINES))
}

/// The same table for any topology of 7 points and triples (edge order = line order).
pub fn ops_for(topology: &Topology) -> Result<Vec<Op>> {
    match lines_of(topology) {
        Ok(lines) => Ok(build_ops(&lines)),
        Err(_) => fail(code::TOPOLOGY, "operations need a topology of 7 points and triples"),
    }
}

fn apply_known(state: State, op: &Op) -> State {
    toggle(state, op.a, op.b, op.target)
}

fn index_in_checked(table: &[Op], a: u8, b: u8, c: u8) -> Result<usize> {
    let (lo, hi) = (a.min(b), a.max(b));
    match table.iter().find(|op| op.target == c && op.a == lo && op.b == hi) {
        Some(op) => Ok(op.index),
        None => not_a_line(a, b, c),
    }
}

/// Index of T(a,b;c) in a table; a and b in either order. E_SITE_RANGE, E_OP_DUPLICATE_SITE, E_OP_NOT_A_LINE.
pub fn op_index_in(table: &[Op], a: i64, b: i64, c: i64) -> Result<usize> {
    let (a, b, c) = check_sites(a, b, c)?;
    index_in_checked(table, a, b, c)
}

/// Index 0..20 of the reference operation T(a,b;c).
pub fn op_index_of(a: i64, b: i64, c: i64) -> Result<usize> {
    op_index_in(ops(), a, b, c)
}

/// Apply reference operation number `op_index`. Refused in this order: (1) state, E_STATE_RANGE;
/// (3) 0..20, E_OP_INDEX_RANGE.
pub fn apply_op(state: i64, op_index: i64) -> Result<State> {
    let s = check_state(state)?;
    if !(0..=20).contains(&op_index) {
        return fail(code::OP_INDEX_RANGE, "an operation index must be from 0 to 20");
    }
    Ok(apply_known(s, &ops()[op_index as usize]))
}

/// `apply_op` for untrusted values: an index that is not a whole number is E_OP_MALFORMED (check 2).
pub fn apply_op_value(state: &Value, op_index: Option<&Value>) -> Result<State> {
    let s = check_state_value(state)?;
    match op_index.and_then(Value::as_whole) {
        Some(k) => apply_op(s as i64, k),
        None => fail(code::OP_MALFORMED, "an operation index must be a whole number"),
    }
}

/// What `identify_ops` found. It never guesses: the caller gets the whole set.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Identified {
    /// Every index k with op k (prev) == next, ascending.
    pub candidates: Vec<usize>,
    /// prev == next, so "nothing was applied" also explains it.
    pub idle_consistent: bool,
    /// `Valid`: exactly one candidate and not idle-consistent. `Invalid`: no candidate and not
    /// idle-consistent. `Ambiguous`: everything else.
    pub quality: Quality,
}

/// Which single operations of a table take prev to next.
pub fn identify_ops_in(table: &[Op], prev: State, next: State) -> Identified {
    let candidates: Vec<usize> = table.iter().filter(|op| apply_known(prev, op) == next).map(|op| op.index).collect();
    let idle_consistent = prev == next;
    let quality = if !idle_consistent && candidates.len() == 1 {
        Quality::Valid
    } else if !idle_consistent && candidates.is_empty() {
        Quality::Invalid
    } else {
        Quality::Ambiguous
    };
    Identified { candidates, idle_consistent, quality }
}

/// `identify_ops_in` over the 21 reference operations.
pub fn identify_ops(prev: State, next: State) -> Identified {
    identify_ops_in(ops(), prev, next)
}

// ---------------------------------------------------------------- relabelings

/// A relabeling: `p[0] = 0` and `p[i]` = image of point i.
pub type Perm = [u8; 8];

/// E_PERM unless p is `[0, p1..p7]` with p1..p7 the numbers 1..7, each once.
pub fn check_perm(p: &[i64]) -> Result<Perm> {
    if p.len() != 8 || p[0] != 0 {
        return fail(code::PERM, "a relabeling is a list of 8 whole numbers: 0, then the images of points 1..7");
    }
    let mut seen = 0u32;
    let mut out = [0u8; 8];
    for i in 1..=7 {
        let v = p[i];
        if !(1..=7).contains(&v) || (seen >> v) & 1 == 1 {
            return fail(code::PERM, "the images of points 1..7 must be 1..7, each once");
        }
        seen |= 1 << v;
        out[i] = v as u8;
    }
    Ok(out)
}

fn keeps_lines(p: &Perm) -> bool {
    let masks = reference_masks();
    FANO_LINES.iter().all(|l| masks.contains(&(bit(p[l[0] as usize]) | bit(p[l[1] as usize]) | bit(p[l[2] as usize]))))
}

/// All line-preserving relabelings, found by trying all 5,040 permutations, sorted
/// lexicographically by `p[1..7]`. There are 168.
pub fn automorphisms() -> &'static [Perm] {
    static ALL: OnceLock<Vec<Perm>> = OnceLock::new();
    ALL.get_or_init(|| {
        fn place(i: usize, p: &mut Perm, used: &mut [bool; 8], out: &mut Vec<Perm>) {
            if i == 8 {
                if keeps_lines(p) {
                    out.push(*p);
                }
                return;
            }
            // Images are tried in ascending order at every position, so the results come out sorted.
            for v in 1..=7u8 {
                if used[v as usize] {
                    continue;
                }
                used[v as usize] = true;
                p[i] = v;
                place(i + 1, p, used, out);
                used[v as usize] = false;
            }
        }
        let mut out = Vec::new();
        place(1, &mut [0u8; 8], &mut [false; 8], &mut out);
        out
    })
}

/// True when p is a permutation in the contract's form AND maps every line onto a line.
pub fn is_automorphism(p: &[i64]) -> bool {
    check_perm(p).map(|p| keeps_lines(&p)).unwrap_or(false)
}

/// Rename the sites of a state: the bit of site `p[i]` in the result is the bit of site i in the
/// input. Works for any permutation, so a test can show that a non-automorphism breaks the fold.
pub fn relabel_state(p: &Perm, state: State) -> State {
    (1..=7u8).filter(|i| state & bit(*i) != 0).fold(0, |out, i| out | bit(p[i as usize]))
}

/// Rename an operation: T(a,b;c) -> T(p[a],p[b];p[c]). The target stays the target.
/// E_OP_INDEX_RANGE for an index outside 0..20; E_OP_NOT_A_LINE when p does not carry that line onto a line.
pub fn relabel_op(p: &Perm, op_index: usize) -> Result<usize> {
    if op_index > 20 {
        return fail(code::OP_INDEX_RANGE, "an operation index must be from 0 to 20");
    }
    let op = &ops()[op_index];
    index_in_checked(ops(), p[op.a as usize], p[op.b as usize], p[op.target as usize])
}

// ---------------------------------------------------------------- self-check, no fixture needed

/// The facts the JavaScript `selfCheckE0` states, computed here with no fixture: 2,688 double
/// applications restore the input, the golden order case, 168 relabelings and their equivariance.
pub fn self_check() -> Vec<(&'static str, bool, String)> {
    let mut out = Vec::new();
    let table = ops();
    let mut restored = 0;
    let mut changed = 0;
    for s in 0..=127u8 {
        for op in table {
            let once = apply_known(s, op);
            if once != s {
                changed += 1;
            }
            if apply_known(once, op) == s {
                restored += 1;
            }
        }
    }
    out.push(("double-application-restores", restored == 2688, format!("{} of 2688 restored; {} single applications change the state", restored, changed)));
    let f = |s: State| apply_known(s, &table[2]);
    let g = |s: State| apply_known(s, &table[17]);
    let golden = g(f(11)) == 79 && f(g(11)) == 15 && f(f(11)) == 11 && g(g(11)) == 11;
    out.push(("golden-order-case", golden, format!("F then G: 11 -> {} -> {}; G then F: 11 -> {} -> {}", f(11), g(f(11)), g(11), f(g(11)))));
    let autos = automorphisms();
    out.push(("relabelings", autos.len() == 168, format!("{} line-preserving relabelings of 5040", autos.len())));
    let mut equal = 0u32;
    for p in autos {
        for s in 0..=127u8 {
            for op in table {
                let k = match relabel_op(p, op.index) {
                    Ok(k) => k,
                    Err(_) => continue,
                };
                if apply_known(relabel_state(p, s), &table[k]) == relabel_state(p, apply_known(s, op)) {
                    equal += 1;
                }
            }
        }
    }
    out.push(("relabeling-commutes-with-the-fold", equal == 451_584, format!("{} of 451584 comparisons equal", equal)));
    out
}

// ---------------------------------------------------------------- E0 as a law

/// What `prepare` freezes for a run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct E0Model {
    pub topology_id: String,
    pub lines: Vec<[u8; 3]>,
    pub line_masks: Vec<u8>,
    pub ops: Vec<Op>,
    pub init_state: State,
    pub init_bits: String,
    pub describe: String,
}

/// The exact fold as a law: input events are folds, time is whole ticks, the seed is not used.
#[derive(Debug, Clone, Copy, Default)]
pub struct E0Law;

const PARAM_KEYS: [&str; 4] = ["initBits", "pairTopology", "tripleTopology", "tripleSeed"];
const INPUT_KEYS: [&str; 5] = ["tick", "kind", "a", "b", "c"];
static INPUT_KINDS: [InputKind; 1] = [InputKind { kind: "fold", fields: &["a", "b", "c"] }];

fn event_op(table: &[Op], event: &Value) -> Result<usize> {
    let (a, b, c) = check_sites_value(event.get("a"), event.get("b"), event.get("c"))?;
    index_in_checked(table, a, b, c)
}

impl LawSpec for E0Law {
    type Model = E0Model;

    fn id(&self) -> &'static str {
        LAW_ID
    }
    fn version(&self) -> &'static str {
        LAW_VERSION
    }
    fn numeric_mode(&self) -> &'static str {
        "bit-exact"
    }
    fn feature_schema(&self) -> &'static str {
        SCHEMA_FEATURES
    }
    fn input_kinds(&self) -> &'static [InputKind] {
        &INPUT_KINDS
    }

    /// E_PARAM, in this order: a `dt`; an unknown parameter; `initBits` not 7 characters of 0/1;
    /// `pairTopology` other than "none"; `tripleTopology` other than "fano" or "shuffled-triple";
    /// a topology set without triples or with pairs.
    fn prepare(&self, manifest: &Value, topo: &TopologySet) -> Result<E0Model> {
        if manifest.get("dt").is_some() {
            return fail(code::PARAM, "the exact fold has no dt: time is whole ticks");
        }
        let params = match manifest.get("parameters").and_then(Value::as_object) {
            Some(p) => p,
            None => return fail(code::PARAM, "parameters must be an object"),
        };
        for (k, _) in params {
            if !PARAM_KEYS.contains(&k.as_str()) {
                return fail(code::PARAM, format!("unknown parameter \"{}\" for the exact fold", k));
            }
        }
        let p = manifest.get("parameters").unwrap();
        let init_bits = match p.get("initBits").and_then(Value::as_str) {
            Some(s) if bits_to_state(s).is_ok() => s.to_string(),
            _ => return fail(code::PARAM, "initBits is required: 7 characters, each 0 or 1, site 1 first"),
        };
        match p.get("pairTopology") {
            None => {}
            Some(Value::Str(s)) if s == "none" => {}
            _ => return fail(code::PARAM, "pairTopology must be \"none\" for the exact fold"),
        }
        let reference = match p.get("tripleTopology") {
            None => true,
            Some(Value::Str(s)) if s == "fano" => true,
            Some(Value::Str(s)) if s == "shuffled-triple" => false,
            _ => return fail(code::PARAM, "tripleTopology must be \"fano\" or \"shuffled-triple\" for the exact fold"),
        };
        let triple = match (&topo.triple, &topo.pair) {
            (Some(t), None) => t,
            _ => return fail(code::PARAM, "the exact fold needs a triple topology and no pair topology"),
        };
        let lines = lines_of(triple)?;
        let describe = format!(
            "E0 exact fold, {}, start {} (site 1 first). Bit-exact; no dt; the seed is not used. Designed calibration.",
            if reference { "reference seven lines".to_string() } else { format!("shuffled-triple control {}", triple.id) },
            init_bits
        );
        Ok(E0Model {
            topology_id: triple.id.clone(),
            line_masks: lines.iter().map(line_mask).collect(),
            ops: build_ops(&lines),
            lines,
            init_state: bits_to_state(&init_bits)?,
            init_bits,
            describe,
        })
    }

    /// One input event `{tick, kind:'fold', a, b, c}`. E_INPUT; `cause` holds the fold's own code.
    fn validate_input(&self, model: &E0Model, event: &Value) -> Result<()> {
        let fields = match event.as_object() {
            Some(o) => o,
            None => return fail(code::INPUT, "an input event must be an object"),
        };
        if event.get("kind").and_then(Value::as_str) != Some("fold") {
            return fail(code::INPUT, "the exact fold accepts only events of kind \"fold\"");
        }
        for (k, _) in fields {
            if !INPUT_KEYS.contains(&k.as_str()) {
                return fail(code::INPUT, format!("unknown field \"{}\" in a fold event", k));
            }
        }
        match event_op(&model.ops, event) {
            Ok(_) => Ok(()),
            Err(err) => Err(ScmError::with_cause(code::INPUT, format!("not a valid fold: {}", err), err.code)),
        }
    }
}

/// The observer of E0: reads states only.
#[derive(Debug, Clone)]
pub struct E0Observer {
    line_masks: Vec<u8>,
    ops: Vec<Op>,
    first: Option<State>,
    last: Option<State>,
    seen: BTreeSet<State>,
    ticks_seen: u32,
    changed_ticks: u32,
    idle_looking_ticks: u32,
    identified_ticks: u32,
    ambiguous_ticks: u32,
    unexplained_ticks: u32,
    first_return_tick: Option<u32>,
}

fn popcount7(s: State) -> i64 {
    (s & 0x7f).count_ones() as i64
}

impl Observer<State> for E0Observer {
    fn observe(&mut self, tick: u32, prev: Option<&State>, state: &State, _numeric_events: &[NumericEvent], _inputs: &[Value]) -> Result<Observed> {
        let state = check_state(*state as i64)?;
        if self.first.is_none() {
            self.first = Some(state);
        }
        self.last = Some(state);
        self.seen.insert(state);
        let full_lines = self.line_masks.iter().filter(|m| state & **m == **m).count() as i64;
        let mut changed_site = Value::int(0);
        let mut changed_to = Value::Null;
        let mut candidate_ops = Value::Null;
        let mut idle_consistent = Value::Null;
        let mut symbols = Vec::new();
        let quality;
        match prev {
            None => {
                symbols.push(format!("{}{}", SYM_STATE_PREFIX, state_to_bits(state)));
                quality = Quality::Valid;
            }
            Some(prev) => {
                self.ticks_seen += 1;
                let diff = prev ^ state;
                let changed = ones_of(diff);
                if changed.is_empty() {
                    symbols.push(SYM_NONE.to_string());
                } else {
                    self.changed_ticks += 1;
                    if changed.len() == 1 {
                        changed_site = Value::int(changed[0] as i64);
                        changed_to = Value::int(((state >> (changed[0] - 1)) & 1) as i64);
                    } else {
                        changed_site = Value::Null;
                    }
                    for site in &changed {
                        let prefix = if state & bit(*site) != 0 { SYM_SET_PREFIX } else { SYM_CLEAR_PREFIX };
                        symbols.push(format!("{}{}", prefix, site));
                    }
                }
                let found = identify_ops_in(&self.ops, *prev, state);
                candidate_ops = Value::int(found.candidates.len() as i64);
                idle_consistent = Value::Bool(found.idle_consistent);
                if found.idle_consistent {
                    self.idle_looking_ticks += 1;
                }
                match found.quality {
                    Quality::Valid => self.identified_ticks += 1,
                    Quality::Ambiguous => self.ambiguous_ticks += 1,
                    _ => self.unexplained_ticks += 1,
                }
                if self.first_return_tick.is_none() && Some(state) == self.first && diff != 0 {
                    self.first_return_tick = Some(tick);
                }
                quality = found.quality;
            }
        }
        let descriptors = Value::obj(vec![
            ("stateInt", Value::int(state as i64)),
            ("weight", Value::int(popcount7(state))),
            ("activeLines", Value::int(full_lines)),
            ("changedSite", changed_site),
            ("changedTo", changed_to),
            ("candidateOps", candidate_ops),
            ("idleConsistent", idle_consistent),
        ]);
        Ok(Observed { descriptors, quality, symbols })
    }

    fn finish(&mut self) -> Finished {
        let validity_entry = |valid: bool, reason: &str, from: i64| {
            Value::obj(vec![("valid", Value::Bool(valid)), ("reason", Value::str(reason)), ("validFromTick", Value::int(from))])
        };
        let from0 = validity_entry(self.last.is_some(), if self.last.is_some() { "exact: counted from the bits" } else { "no state was observed" }, 0);
        let from1 = validity_entry(
            self.ticks_seen > 0,
            if self.ticks_seen > 0 { "exact: every single operation was tried on the previous state" } else { "needs a previous state: not defined at tick 0" },
            1,
        );
        let opt = |v: Option<Value>| v.unwrap_or(Value::Null);
        let n = |v: u32| Value::int(v as i64);
        let metrics = Value::obj(vec![
            ("ticksObserved", n(self.ticks_seen)),
            ("finalStateInt", opt(self.last.map(|s| Value::int(s as i64)))),
            ("finalBits", opt(self.last.map(|s| Value::str(state_to_bits(s))))),
            ("finalWeight", opt(self.last.map(|s| Value::int(popcount7(s))))),
            ("distinctStates", Value::int(self.seen.len() as i64)),
            ("changedTicks", n(self.changed_ticks)),
            ("unchangedTicks", n(self.idle_looking_ticks)),
            ("identifiedTicks", n(self.identified_ticks)),
            ("ambiguousTicks", n(self.ambiguous_ticks)),
            ("unexplainedTicks", n(self.unexplained_ticks)),
            ("firstReturnTick", opt(self.first_return_tick.map(n))),
        ]);
        let validity = Value::obj(vec![("weight", from0.clone()), ("activeLines", from0), ("candidateOps", from1)]);
        let symbols = self.last.map(|s| vec![format!("{}{}", SYM_STATE_PREFIX, state_to_bits(s))]).unwrap_or_default();
        Finished { metrics, validity, symbols }
    }
}

impl Law for E0Law {
    type State = State;
    type Observer = E0Observer;

    fn state_kind(&self) -> &'static str {
        "bits7"
    }
    fn state_schema(&self) -> &'static str {
        SCHEMA_STATE
    }
    fn time(&self) -> TimeKind {
        TimeKind::Ticks
    }
    fn symbol_prefix(&self) -> &'static str {
        "scm.fano.e0."
    }
    fn idle_label(&self) -> Option<&'static str> {
        Some(LABEL_IDLE)
    }

    fn init(&self, model: &E0Model) -> State {
        model.init_state
    }

    /// Apply this tick's folds in list order. A tick with no event changes nothing.
    fn step(&self, model: &E0Model, state: &State, events: &[Value], _tick: u32) -> Result<StepOut<State>> {
        let mut s = check_state(*state as i64)?;
        for ev in events {
            s = apply_known(s, &model.ops[event_op(&model.ops, ev)?]);
        }
        Ok(StepOut { state: s, numeric_events: Vec::new(), fatal: None })
    }

    fn serialize_state(&self, state: &State) -> Result<Value> {
        Ok(Value::obj(vec![("bits", Value::str(state_to_bits(check_state(*state as i64)?)))]))
    }

    fn parse_state(&self, value: &Value) -> Result<State> {
        match value.as_object().and_then(|_| value.get("bits")).and_then(Value::as_str) {
            Some(bits) => bits_to_state(bits),
            None => fail(code::STATE_RANGE, "a serialized E0 state is {\"bits\":\"...\"}"),
        }
    }

    fn state_digest(&self, state: &State) -> Result<String> {
        digest_of(&Value::obj(vec![("schema", Value::str(SCHEMA_STATE)), ("bits", Value::str(state_to_bits(check_state(*state as i64)?)))]))
    }

    /// 0 or 1 for sites 1..7.
    fn site_values(&self, state: &State) -> Vec<f64> {
        (0..7).map(|i| ((state >> i) & 1) as f64).collect()
    }

    /// Hamming distance: the number of sites that differ.
    fn distance(&self, a: &State, b: &State) -> f64 {
        popcount7(a ^ b) as f64
    }

    /// For each site: bit in a minus bit in b (-1, 0 or 1).
    fn site_diff(&self, a: &State, b: &State) -> Vec<f64> {
        (0..7).map(|i| ((a >> i) & 1) as f64 - ((b >> i) & 1) as f64).collect()
    }

    /// The annotation label of a fold event, controls ascending: `scm.label.e0.op.t-1-2-3`.
    fn label_input(&self, event: &Value) -> String {
        let site = |k: &str| event.get(k).and_then(Value::as_whole).unwrap_or(0);
        let (a, b) = (site("a"), site("b"));
        format!("{}{}-{}-{}", LABEL_OP_PREFIX, a.min(b), a.max(b), site("c"))
    }

    fn create_observer(&self, model: &E0Model) -> E0Observer {
        E0Observer {
            line_masks: model.line_masks.clone(),
            ops: model.ops.clone(),
            first: None,
            last: None,
            seen: BTreeSet::new(),
            ticks_seen: 0,
            changed_ticks: 0,
            idle_looking_ticks: 0,
            identified_ticks: 0,
            ambiguous_ticks: 0,
            unexplained_ticks: 0,
            first_return_tick: None,
        }
    }
}
