//! scm-model: the data side of the exact part of SpaceChild Morphogenesis, in Rust.
//!
//! Canonical JSON (with ECMAScript number text), SHA-256 digests, the project's generator,
//! topology, and the checks a manifest and its inputs pass before anything runs. Written from
//! docs/CONTRACTS.md and docs/FOLD.md; the JavaScript kernel stays the reference and equality of
//! digests with it is the bar. Standard library only.

pub mod detmath;
pub mod digest;
pub mod error;
pub mod json;
pub mod manifest;
pub mod prng;
pub mod protocol;
pub mod sha256;
pub mod topology;

pub use error::{code, ScmError};
pub use json::Value;
