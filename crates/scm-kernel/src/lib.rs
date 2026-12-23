//! scm-kernel: the running side of the exact part of SpaceChild Morphogenesis, in Rust.
//!
//! The Law interface, the exact fold E0, and the run loop that produces the five digests of a run.
//! A third implementation beside the JavaScript kernel (the reference) and the Python oracle,
//! written from docs/CONTRACTS.md and docs/FOLD.md. Equality of digests is the bar. Agreement of
//! this kernel with the reference is evidence that a run can be reproduced, and nothing more: a
//! registered protocol is never rerun on a different kernel for its result.

pub mod conform;
pub mod e0;
pub mod law;
pub mod registry;
pub mod run;

/// The revision of this implementation. It goes into meta.json only; a manifest names the
/// reference kernel (`scm-js/0.1.0`) so that a model has one digest whichever kernel runs it.
pub const IMPLEMENTATION_REVISION: &str = "scm-rs/0.1.0";
