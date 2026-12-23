//! Digests: `sha256:` + 64 hex digits of the UTF-8 bytes of a text (docs/CONTRACTS.md, section 2.3).

use crate::error::Result;
use crate::json::{canonical_json, Value};
use crate::sha256::sha256_hex;

/// `sha256:` + hex of the UTF-8 bytes of exactly this text.
pub fn digest_text(text: &str) -> String {
    format!("sha256:{}", sha256_hex(text.as_bytes()))
}

/// `sha256:` + hex of exactly these bytes.
pub fn digest_bytes(bytes: &[u8]) -> String {
    format!("sha256:{}", sha256_hex(bytes))
}

/// Digest of a value: `digest_text(canonical_json(value))`.
pub fn digest_of(value: &Value) -> Result<String> {
    Ok(digest_text(&canonical_json(value)?))
}

/// Digest of a text FILE (a protocol, a report): CRLF is made LF first.
pub fn digest_file_text(text: &str) -> String {
    digest_text(&text.replace("\r\n", "\n"))
}

/// Records as JSON Lines: the canonical text of each record, each followed by one line feed.
pub fn to_jsonl(records: &[Value]) -> Result<String> {
    let mut s = String::new();
    for r in records {
        s.push_str(&canonical_json(r)?);
        s.push('\n');
    }
    Ok(s)
}

/// Digest of a list of records as it would be written to a .jsonl file.
pub fn digest_jsonl(records: &[Value]) -> Result<String> {
    Ok(digest_text(&to_jsonl(records)?))
}

/// True for `sha256:` followed by exactly 64 lower-case hex digits.
pub fn is_digest(s: &str) -> bool {
    match s.strip_prefix("sha256:") {
        Some(hex) => hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)),
        None => false,
    }
}
