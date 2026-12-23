//! scm-wasm: the Rust core's continuous laws (E1, E2) behind a small, fixed set of exported
//! functions, for a WebAssembly build with no imports. States only, as in scm-kernel/src/flow.rs:
//! no measures, no observations. The JavaScript kernel stays the reference; this module steps
//! nothing the Rust core would refuse (every reserved seed is refused in `validate` and `init`,
//! and there is no grant and no switch).
//!
//! Build (from crates/, offline):
//!   cargo build --offline --release --target wasm32-unknown-unknown -p scm-wasm
//!
//! How a caller talks to it. No pointer crosses the boundary and there is no `unsafe` block:
//! bytes go in one at a time and come out one at a time, numbers come out as f64.
//!
//!   scm_in_reset()            empty the input buffer
//!   scm_in_push(byte)         append one byte (0..255) of UTF-8 text; at most 8 MiB
//!   scm_validate() -> i32     the input is `{"manifest":{...},"inputs":{...}|null}`; 0 = valid,
//!                             1 = refused (the output buffer holds `CODE: words`)
//!   scm_init() -> i32         the same check, then a run at tick 0; 0 = ready, 1 = refused.
//!                             The exact law E0 is refused here with E_NOT_IMPLEMENTED.
//!   scm_step() -> i32         one step. 0 = stepped, still ready; 1 = stepped, the last tick is
//!                             reached; 2 = the run ended invalid (overflow or a value that is not
//!                             finite); 3 = nothing done (no run, or the run was not ready)
//!   scm_tick() -> u32         the current tick
//!   scm_max_ticks() -> u32
//!   scm_site(i) -> f64        value of site i (0..6) of the current state; NaN outside or with no run
//!   scm_drive(i) -> f64       drive of site i
//!   scm_serialise() -> i32    put the canonical JSON of the serialized state into the output
//!                             buffer; its length in bytes, or -1 with no run
//!   scm_state_digest() -> i32 the same for the state digest text (71 bytes)
//!   scm_out_len() -> u32, scm_out(i) -> u32     read the output buffer; 256 outside it
//!
//! One run at a time; a second `scm_init` replaces the first.
//!
//! About `unsafe`: this file has no `unsafe` block, function or impl. The exported functions carry
//! `#[no_mangle]` so that the module exports them by name; the compiler's `unsafe_code` lint counts
//! that attribute, so the crate cannot say `forbid(unsafe_code)` the way a reader might expect.

use scm_kernel::e1::E1Law;
use scm_kernel::e2::E2Law;
use scm_kernel::flow::{serialize_state, state_digest, FlowSim, Real7};
use scm_kernel::registry::{validate_manifest, Validated};
use scm_model::error::{code, fail, Result};
use scm_model::json::{canonical_json, parse_json_strict, Value};
use std::cell::RefCell;

/// The most input bytes kept: room for a manifest and the largest accepted inputs file.
pub const MAX_INPUT_BYTES: usize = 8 * 1024 * 1024;

enum Run {
    None,
    E1(FlowSim<E1Law>),
    E2(FlowSim<E2Law>),
}

struct Module {
    input: Vec<u8>,
    output: Vec<u8>,
    overflowed: bool,
    run: Run,
}

thread_local! {
    static MODULE: RefCell<Module> = const { RefCell::new(Module { input: Vec::new(), output: Vec::new(), overflowed: false, run: Run::None }) };
}

fn check(input: &[u8], overflowed: bool) -> Result<Validated> {
    if overflowed {
        return fail(code::INPUT_SIZE, format!("more than {} bytes were pushed", MAX_INPUT_BYTES));
    }
    let text = match std::str::from_utf8(input) {
        Ok(t) => t,
        Err(_) => return fail(code::MANIFEST, "the input is not UTF-8 text"),
    };
    let both = parse_json_strict(text)?;
    let manifest = match both.get("manifest") {
        Some(m) => m,
        None => return fail(code::MANIFEST, "the input must be {\"manifest\":{...},\"inputs\":{...}|null}"),
    };
    validate_manifest(manifest, both.get("inputs"))
}

fn refuse(m: &mut Module, e: scm_model::ScmError) -> i32 {
    m.output = e.to_string().into_bytes();
    1
}

fn state_of(run: &Run) -> Option<(&Real7, u32, u32)> {
    match run {
        Run::None => None,
        Run::E1(s) => Some((&s.state, s.tick, s.max_ticks)),
        Run::E2(s) => Some((&s.state, s.tick, s.max_ticks)),
    }
}

// ---- the same functions as plain Rust, so that the native tests call exactly what the module exports

pub fn in_reset() {
    MODULE.with(|m| {
        let mut m = m.borrow_mut();
        m.input.clear();
        m.overflowed = false;
    })
}

pub fn in_push(byte: u32) {
    MODULE.with(|m| {
        let mut m = m.borrow_mut();
        if byte > 255 || m.input.len() >= MAX_INPUT_BYTES {
            m.overflowed = true;
        } else {
            m.input.push(byte as u8);
        }
    })
}

pub fn validate() -> i32 {
    MODULE.with(|m| {
        let mut m = m.borrow_mut();
        m.output.clear();
        match check(&m.input, m.overflowed) {
            Ok(_) => 0,
            Err(e) => refuse(&mut m, e),
        }
    })
}

pub fn init() -> i32 {
    MODULE.with(|m| {
        let mut m = m.borrow_mut();
        m.output.clear();
        m.run = Run::None;
        match check(&m.input, m.overflowed) {
            Ok(Validated::E1(c)) => {
                m.run = Run::E1(FlowSim::new(c));
                0
            }
            Ok(Validated::E2(c)) => {
                m.run = Run::E2(FlowSim::new(c));
                0
            }
            Ok(Validated::E0(_)) => refuse(&mut m, scm_model::ScmError::new(code::NOT_IMPLEMENTED, "this module steps the continuous laws only; the exact law is not in it")),
            Err(e) => refuse(&mut m, e),
        }
    })
}

pub fn step() -> i32 {
    MODULE.with(|m| {
        let mut m = m.borrow_mut();
        let (stepped, status) = match &mut m.run {
            Run::None => return 3,
            Run::E1(s) => (s.step(), s.status()),
            Run::E2(s) => (s.step(), s.status()),
        };
        match (stepped, status) {
            (false, _) => 3,
            (true, "ready") => 0,
            (true, "done") => 1,
            _ => 2,
        }
    })
}

pub fn tick() -> u32 {
    MODULE.with(|m| state_of(&m.borrow().run).map(|s| s.1).unwrap_or(0))
}

pub fn max_ticks() -> u32 {
    MODULE.with(|m| state_of(&m.borrow().run).map(|s| s.2).unwrap_or(0))
}

pub fn site(i: u32) -> f64 {
    MODULE.with(|m| state_of(&m.borrow().run).and_then(|s| s.0.y.get(i as usize).copied()).map(scm_kernel::flow::recorded).unwrap_or(f64::NAN))
}

pub fn drive(i: u32) -> f64 {
    MODULE.with(|m| state_of(&m.borrow().run).and_then(|s| s.0.u.get(i as usize).copied()).map(scm_kernel::flow::recorded).unwrap_or(f64::NAN))
}

fn put(text: Result<String>, m: &mut Module) -> i32 {
    match text {
        Ok(t) => {
            m.output = t.into_bytes();
            m.output.len() as i32
        }
        Err(e) => {
            m.output = e.to_string().into_bytes();
            -1
        }
    }
}

pub fn serialise() -> i32 {
    MODULE.with(|m| {
        let mut m = m.borrow_mut();
        let text = match &m.run {
            Run::None => fail(code::RUN_STATE, "no run"),
            Run::E1(s) => canonical_json(&serialize_state::<E1Law>(&s.state)),
            Run::E2(s) => canonical_json(&serialize_state::<E2Law>(&s.state)),
        };
        put(text, &mut m)
    })
}

pub fn state_digest_text() -> i32 {
    MODULE.with(|m| {
        let mut m = m.borrow_mut();
        let text = match &m.run {
            Run::None => fail(code::RUN_STATE, "no run"),
            Run::E1(s) => state_digest::<E1Law>(&s.state),
            Run::E2(s) => state_digest::<E2Law>(&s.state),
        };
        put(text, &mut m)
    })
}

pub fn out_len() -> u32 {
    MODULE.with(|m| m.borrow().output.len() as u32)
}

pub fn out(i: u32) -> u32 {
    MODULE.with(|m| m.borrow().output.get(i as usize).map(|b| *b as u32).unwrap_or(256))
}

/// The output buffer as text (for native callers and tests).
pub fn out_text() -> String {
    MODULE.with(|m| String::from_utf8_lossy(&m.borrow().output).into_owned())
}

/// Push a whole text (for native callers and tests).
pub fn set_input(manifest: &Value, inputs: Option<&Value>) -> Result<()> {
    let both = Value::obj(vec![("manifest", manifest.clone()), ("inputs", inputs.cloned().unwrap_or(Value::Null))]);
    in_reset();
    for b in canonical_json(&both)?.bytes() {
        in_push(b as u32);
    }
    Ok(())
}

// ---- the exports

#[no_mangle]
pub extern "C" fn scm_in_reset() {
    in_reset()
}
#[no_mangle]
pub extern "C" fn scm_in_push(byte: u32) {
    in_push(byte)
}
#[no_mangle]
pub extern "C" fn scm_validate() -> i32 {
    validate()
}
#[no_mangle]
pub extern "C" fn scm_init() -> i32 {
    init()
}
#[no_mangle]
pub extern "C" fn scm_step() -> i32 {
    step()
}
#[no_mangle]
pub extern "C" fn scm_tick() -> u32 {
    tick()
}
#[no_mangle]
pub extern "C" fn scm_max_ticks() -> u32 {
    max_ticks()
}
#[no_mangle]
pub extern "C" fn scm_site(i: u32) -> f64 {
    site(i)
}
#[no_mangle]
pub extern "C" fn scm_drive(i: u32) -> f64 {
    drive(i)
}
#[no_mangle]
pub extern "C" fn scm_serialise() -> i32 {
    serialise()
}
#[no_mangle]
pub extern "C" fn scm_state_digest() -> i32 {
    state_digest_text()
}
#[no_mangle]
pub extern "C" fn scm_out_len() -> u32 {
    out_len()
}
#[no_mangle]
pub extern "C" fn scm_out(i: u32) -> u32 {
    out(i)
}
