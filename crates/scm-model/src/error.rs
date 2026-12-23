//! One error type. Every refusal carries a stable code, the same text the JavaScript kernel uses
//! (`ERR` in src/kernel/contracts.js), so tests compare codes and never prose.

use std::fmt;

/// The codes. The values are part of the contract (docs/CONTRACTS.md).
pub mod code {
    pub const NOT_IMPLEMENTED: &str = "E_NOT_IMPLEMENTED";
    pub const CANON: &str = "E_CANON";
    pub const DIGEST_MISMATCH: &str = "E_DIGEST_MISMATCH";
    pub const TOPOLOGY: &str = "E_TOPOLOGY";
    pub const TOPOLOGY_SIZE: &str = "E_TOPOLOGY_SIZE";
    pub const STATE_RANGE: &str = "E_STATE_RANGE";
    pub const OP_MALFORMED: &str = "E_OP_MALFORMED";
    pub const SITE_RANGE: &str = "E_SITE_RANGE";
    pub const OP_DUPLICATE_SITE: &str = "E_OP_DUPLICATE_SITE";
    pub const OP_NOT_A_LINE: &str = "E_OP_NOT_A_LINE";
    pub const LINE_RANGE: &str = "E_LINE_RANGE";
    pub const OP_TARGET_NOT_ON_LINE: &str = "E_OP_TARGET_NOT_ON_LINE";
    pub const OP_INDEX_RANGE: &str = "E_OP_INDEX_RANGE";
    pub const PERM: &str = "E_PERM";
    pub const MANIFEST: &str = "E_MANIFEST";
    pub const MANIFEST_SIZE: &str = "E_MANIFEST_SIZE";
    pub const UNKNOWN_LAW: &str = "E_UNKNOWN_LAW";
    pub const HELD_OUT_SEED: &str = "E_HELD_OUT_SEED";
    pub const SEED_NOT_RELEASED: &str = "E_SEED_NOT_RELEASED";
    pub const PARAM: &str = "E_PARAM";
    pub const INPUT: &str = "E_INPUT";
    pub const INPUT_SIZE: &str = "E_INPUT_SIZE";
    pub const NON_FINITE: &str = "E_NON_FINITE";
    pub const RUN_STATE: &str = "E_RUN_STATE";
    pub const EXPORT_SIZE: &str = "E_EXPORT_SIZE";
    pub const SYMBOL: &str = "E_SYMBOL";
}

/// A refusal: a stable code and plain words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScmError {
    pub code: &'static str,
    pub message: String,
    /// For E_INPUT raised by a law: the code of the underlying refusal (the fold's own code).
    pub cause: Option<&'static str>,
}

impl ScmError {
    pub fn new(code: &'static str, message: impl Into<String>) -> ScmError {
        ScmError { code, message: message.into(), cause: None }
    }
    pub fn with_cause(code: &'static str, message: impl Into<String>, cause: &'static str) -> ScmError {
        ScmError { code, message: message.into(), cause: Some(cause) }
    }
}

impl fmt::Display for ScmError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for ScmError {}

pub type Result<T> = std::result::Result<T, ScmError>;

/// Shorthand: `Err(ScmError::new(code, message))`.
pub fn fail<T>(code: &'static str, message: impl Into<String>) -> Result<T> {
    Err(ScmError::new(code, message))
}
