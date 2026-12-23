//! JSON values, a strict reader, and the canonical writer.
//!
//! The canonical text must be byte-for-byte what the JavaScript kernel writes
//! (docs/CONTRACTS.md, section 2.3): keys sorted by UTF-16 code unit, no white space, numbers written
//! as ECMAScript writes them, `-0` written as `0`, text escaped as `JSON.stringify` escapes it.
//!
//! One stated difference from JavaScript: a JavaScript string can hold half of a surrogate pair
//! (`"\ud800"` alone). A Rust `String` cannot, so the reader here refuses such text instead of
//! carrying it. Nothing in the contract uses one.

use crate::error::{code, fail, Result, ScmError};
use std::cmp::Ordering;
use std::collections::HashSet;

/// A JSON value. Every number is an IEEE-754 double, as in JavaScript. Objects keep the order in
/// which their keys were read or added; the canonical writer sorts them.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Value>),
    Obj(Vec<(String, Value)>),
}

impl Value {
    pub fn str(s: impl Into<String>) -> Value {
        Value::Str(s.into())
    }
    pub fn int(n: i64) -> Value {
        Value::Num(n as f64)
    }
    /// An object from (key, value) pairs, in the order given.
    pub fn obj(pairs: Vec<(&str, Value)>) -> Value {
        Value::Obj(pairs.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
    }
    pub fn is_null(&self) -> bool {
        matches!(self, Value::Null)
    }
    pub fn as_str(&self) -> Option<&str> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }
    pub fn as_f64(&self) -> Option<f64> {
        match self {
            Value::Num(x) => Some(*x),
            _ => None,
        }
    }
    pub fn as_bool(&self) -> Option<bool> {
        match self {
            Value::Bool(b) => Some(*b),
            _ => None,
        }
    }
    pub fn as_array(&self) -> Option<&Vec<Value>> {
        match self {
            Value::Arr(a) => Some(a),
            _ => None,
        }
    }
    pub fn as_object(&self) -> Option<&Vec<(String, Value)>> {
        match self {
            Value::Obj(o) => Some(o),
            _ => None,
        }
    }
    /// A number with no fractional part (what JavaScript calls `Number.isInteger`), as an i64.
    /// Numbers beyond the i64 range are whole in JavaScript too; they are returned saturated, which
    /// is enough for every range check in the contract.
    pub fn as_whole(&self) -> Option<i64> {
        match self {
            Value::Num(x) if x.is_finite() && x.fract() == 0.0 => Some(*x as i64),
            _ => None,
        }
    }
    /// The value under a key of an object (the last one, if a hand-built object repeats a key).
    pub fn get(&self, key: &str) -> Option<&Value> {
        match self {
            Value::Obj(o) => o.iter().rev().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }
    /// The JavaScript `typeof` word, with "list" and "null" told apart for messages.
    pub fn kind(&self) -> &'static str {
        match self {
            Value::Null => "null",
            Value::Bool(_) => "boolean",
            Value::Num(_) => "number",
            Value::Str(_) => "string",
            Value::Arr(_) => "list",
            Value::Obj(_) => "object",
        }
    }
}

/// Length of a text in UTF-16 code units: what JavaScript's `.length` counts. The contract's
/// limits on text are stated in these units.
pub fn utf16_len(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// Order of two texts by UTF-16 code unit: the default JavaScript string order.
/// It differs from byte order only between U+E000..U+FFFF and the characters above U+FFFF.
pub fn cmp_utf16(a: &str, b: &str) -> Ordering {
    if a.is_ascii() && b.is_ascii() {
        return a.as_bytes().cmp(b.as_bytes());
    }
    a.encode_utf16().cmp(b.encode_utf16())
}

// ---------------------------------------------------------------- numbers

/// Digits and exponent of "d.ddd e X" text.
fn split_sci(sci: &str) -> (String, i32) {
    let (mantissa, exp) = sci.split_once('e').expect("exponent form");
    (mantissa.chars().filter(|c| *c != '.').collect(), exp.parse().expect("exponent"))
}

/// The decimal digits ECMAScript uses for a positive finite double, and the exponent of the first
/// digit. The rule (ECMA-262, Number::toString): the fewest digits that read back to the same
/// double; among those, the value closest to the double; and when two are equally close, the one
/// whose last digit is even.
///
/// Rust's `{:e}` gives the fewest digits and the closest value, but it does not promise the even
/// choice on an exact tie (it writes 1361575103471576.25 as ...576.3 where JavaScript writes
/// ...576.2). A tie means the double's exact decimal expansion is one digit longer than the short
/// form and ends in 5. That case is found here from the exact expansion and decided by the rule.
fn shortest_digits(x: f64) -> (String, i32) {
    let (digits, e) = split_sci(&format!("{:e}", x));
    let k = digits.len();
    // The double rounded to k + 1 digits. Unless that ends in 5 the expansion cannot be a tie.
    let (wide, _) = split_sci(&format!("{:.*e}", k, x));
    if !wide.ends_with('5') {
        return (digits, e);
    }
    // The exact expansion: a double has at most 767 significant decimal digits.
    let (exact, exact_e) = split_sci(&format!("{:.*e}", 780, x));
    if !exact[..k + 1].ends_with('5') || exact[k + 1..].bytes().any(|b| b != b'0') {
        return (digits, e);
    }
    // An exact tie between the k-digit numbers just below and just above.
    let lo = exact[..k].to_string();
    let mut hi: Vec<u8> = lo.bytes().collect();
    let mut hi_e = exact_e;
    let mut i = k;
    loop {
        if i == 0 {
            hi.insert(0, b'1');
            hi.pop();
            hi_e += 1;
            break;
        }
        i -= 1;
        if hi[i] == b'9' {
            hi[i] = b'0';
        } else {
            hi[i] += 1;
            break;
        }
    }
    let hi = String::from_utf8(hi).expect("digits");
    let reads_back = |d: &str, first_exp: i32| format!("{}e{}", d, first_exp - (k as i32 - 1)).parse::<f64>().map(|y| y == x).unwrap_or(false);
    let last_even = |d: &str| (d.as_bytes()[k - 1] - b'0') % 2 == 0;
    let (chosen, chosen_e) = match (reads_back(&lo, exact_e), reads_back(&hi, hi_e)) {
        (true, true) => {
            if last_even(&lo) {
                (lo, exact_e)
            } else {
                (hi, hi_e)
            }
        }
        (true, false) => (lo, exact_e),
        (false, true) => (hi, hi_e),
        (false, false) => (digits, e),
    };
    let trimmed = chosen.trim_end_matches('0');
    (if trimmed.is_empty() { "0".to_string() } else { trimmed.to_string() }, chosen_e)
}

/// The text ECMAScript gives a finite number (`Number::toString`, radix 10): the shortest digits
/// that read back to the same double, plain notation while the decimal exponent n satisfies
/// -6 < n <= 21, exponent notation outside that. `-0` gives `"0"`.
///
/// fixtures/float-format-vectors.json holds what JavaScript prints, and a test compares every line.
pub fn number_text(x: f64) -> String {
    debug_assert!(x.is_finite());
    if x == 0.0 {
        return "0".to_string();
    }
    let (digits, e) = shortest_digits(x.abs());
    let k = digits.len() as i32;
    let n = e + 1; // the value is 0.DIGITS times ten to the n
    let mut out = String::with_capacity(digits.len() + 8);
    if x < 0.0 {
        out.push('-');
    }
    if k <= n && n <= 21 {
        out.push_str(&digits);
        for _ in 0..(n - k) {
            out.push('0');
        }
    } else if 0 < n && n <= 21 {
        out.push_str(&digits[..n as usize]);
        out.push('.');
        out.push_str(&digits[n as usize..]);
    } else if -6 < n && n <= 0 {
        out.push_str("0.");
        for _ in 0..(-n) {
            out.push('0');
        }
        out.push_str(&digits);
    } else {
        out.push_str(&digits[..1]);
        if k > 1 {
            out.push('.');
            out.push_str(&digits[1..]);
        }
        out.push('e');
        out.push(if n - 1 < 0 { '-' } else { '+' });
        out.push_str(&(n - 1).abs().to_string());
    }
    out
}

// ---------------------------------------------------------------- writing

/// Text in double quotes, escaped as `JSON.stringify` escapes it: `"` and `\`, the five short
/// escapes, and `\u00xx` (lower-case hex) for the other characters below U+0020. Nothing else.
pub fn quote_into(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                out.push_str("\\u00");
                out.push(char::from_digit((c as u32) >> 4, 16).unwrap());
                out.push(char::from_digit((c as u32) & 15, 16).unwrap());
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

fn sorted_keys(pairs: &[(String, Value)]) -> Vec<&(String, Value)> {
    let mut refs: Vec<&(String, Value)> = pairs.iter().collect();
    refs.sort_by(|a, b| cmp_utf16(&a.0, &b.0));
    refs
}

fn canon_into(out: &mut String, v: &Value) -> Result<()> {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Num(x) => {
            if !x.is_finite() {
                return fail(code::CANON, "a number that is not finite cannot be serialized");
            }
            out.push_str(&number_text(*x));
        }
        Value::Str(s) => quote_into(out, s),
        Value::Arr(a) => {
            out.push('[');
            for (i, item) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                canon_into(out, item)?;
            }
            out.push(']');
        }
        Value::Obj(o) => {
            out.push('{');
            for (i, (k, item)) in sorted_keys(o).into_iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                quote_into(out, k);
                out.push(':');
                canon_into(out, item)?;
            }
            out.push('}');
        }
    }
    Ok(())
}

/// Canonical JSON text of a value. E_CANON for a number that is not finite.
pub fn canonical_json(v: &Value) -> Result<String> {
    let mut out = String::new();
    canon_into(&mut out, v)?;
    Ok(out)
}

/// The value as `JSON.parse(canonicalJson(v))` leaves it: keys in sorted order, `-0` made `0`.
/// This is the "frozen copy" the JavaScript kernel keeps of a manifest and of inputs.
pub fn normalized(v: &Value) -> Result<Value> {
    Ok(match v {
        Value::Num(x) => {
            if !x.is_finite() {
                return fail(code::CANON, "a number that is not finite cannot be serialized");
            }
            Value::Num(if *x == 0.0 { 0.0 } else { *x })
        }
        Value::Arr(a) => Value::Arr(a.iter().map(normalized).collect::<Result<Vec<_>>>()?),
        Value::Obj(o) => {
            let mut out = Vec::with_capacity(o.len());
            for (k, item) in sorted_keys(o) {
                out.push((k.clone(), normalized(item)?));
            }
            Value::Obj(out)
        }
        other => other.clone(),
    })
}

fn pretty_into(out: &mut String, v: &Value, depth: usize) -> Result<()> {
    let pad = |out: &mut String, d: usize| {
        for _ in 0..d {
            out.push_str("  ");
        }
    };
    match v {
        Value::Arr(a) if !a.is_empty() => {
            out.push_str("[\n");
            for (i, item) in a.iter().enumerate() {
                pad(out, depth + 1);
                pretty_into(out, item, depth + 1)?;
                out.push_str(if i + 1 < a.len() { ",\n" } else { "\n" });
            }
            pad(out, depth);
            out.push(']');
        }
        Value::Obj(o) if !o.is_empty() => {
            out.push_str("{\n");
            for (i, (k, item)) in o.iter().enumerate() {
                pad(out, depth + 1);
                quote_into(out, k);
                out.push_str(": ");
                pretty_into(out, item, depth + 1)?;
                out.push_str(if i + 1 < o.len() { ",\n" } else { "\n" });
            }
            pad(out, depth);
            out.push('}');
        }
        other => canon_into(out, other)?,
    }
    Ok(())
}

/// Indented text with keys in the order they are held: what `JSON.stringify(v, null, 2)` gives.
/// Used for result.json, which people read and which is not under a digest of its own.
pub fn pretty_json(v: &Value) -> Result<String> {
    let mut out = String::new();
    pretty_into(&mut out, v, 0)?;
    Ok(out)
}

// ---------------------------------------------------------------- reading

/// Lists and objects may be nested this deep and no deeper. JavaScript reads deeper text; nothing
/// in the contract nests beyond four levels. A stated difference (crates/RUST.md).
pub const MAX_DEPTH: usize = 256;
/// The most values (numbers, texts, words, lists, objects) one text may hold. The largest
/// accepted inputs file holds about 340,000. The bound keeps the value tree from growing far
/// beyond the text it was read from. A stated difference (crates/RUST.md).
pub const MAX_VALUES: usize = 2_000_000;
/// An object with more keys than this finds a repeated key through a set, not by scanning.
const SCAN_KEYS: usize = 16;

struct Reader<'a> {
    src: &'a [u8],
    text: &'a str,
    at: usize,
    code: &'static str,
    values: usize,
}

impl<'a> Reader<'a> {
    fn err<T>(&self, what: &str) -> Result<T> {
        Err(ScmError::new(self.code, format!("the text is not JSON ({} at byte {})", what, self.at)))
    }
    fn peek(&self) -> Option<u8> {
        self.src.get(self.at).copied()
    }
    fn skip_space(&mut self) {
        while let Some(b) = self.peek() {
            if b == b' ' || b == b'\t' || b == b'\n' || b == b'\r' {
                self.at += 1;
            } else {
                break;
            }
        }
    }
    fn word(&mut self, w: &str, v: Value) -> Result<Value> {
        if self.src[self.at..].starts_with(w.as_bytes()) {
            self.at += w.len();
            Ok(v)
        } else {
            self.err("unknown word")
        }
    }
    fn value(&mut self, depth: usize) -> Result<Value> {
        self.values += 1;
        if self.values > MAX_VALUES {
            return self.err("more values than this implementation reads from one text");
        }
        self.skip_space();
        match self.peek() {
            None => self.err("the text ends early"),
            Some(b'n') => self.word("null", Value::Null),
            Some(b't') => self.word("true", Value::Bool(true)),
            Some(b'f') => self.word("false", Value::Bool(false)),
            Some(b'"') => Ok(Value::Str(self.string()?)),
            Some(b'[') => {
                if depth >= MAX_DEPTH {
                    return self.err("nested too deep");
                }
                self.at += 1;
                let mut items = Vec::new();
                self.skip_space();
                if self.peek() == Some(b']') {
                    self.at += 1;
                    return Ok(Value::Arr(items));
                }
                loop {
                    items.push(self.value(depth + 1)?);
                    self.skip_space();
                    match self.peek() {
                        Some(b',') => self.at += 1,
                        Some(b']') => {
                            self.at += 1;
                            return Ok(Value::Arr(items));
                        }
                        _ => return self.err("expected , or ]"),
                    }
                }
            }
            Some(b'{') => {
                if depth >= MAX_DEPTH {
                    return self.err("nested too deep");
                }
                self.at += 1;
                let mut pairs: Vec<(String, Value)> = Vec::new();
                // Keys already seen, kept once the object is too large to scan for each new key.
                let mut seen: Option<HashSet<String>> = None;
                self.skip_space();
                if self.peek() == Some(b'}') {
                    self.at += 1;
                    return Ok(Value::Obj(pairs));
                }
                loop {
                    self.skip_space();
                    if self.peek() != Some(b'"') {
                        return self.err("expected a key in double quotes");
                    }
                    let key = self.string()?;
                    let twice = match &mut seen {
                        Some(set) => !set.insert(key.clone()),
                        None => {
                            let found = pairs.iter().any(|(k, _)| *k == key);
                            if !found && pairs.len() >= SCAN_KEYS {
                                let mut set: HashSet<String> = pairs.iter().map(|(k, _)| k.clone()).collect();
                                set.insert(key.clone());
                                seen = Some(set);
                            }
                            found
                        }
                    };
                    if twice {
                        let shown: String = key.chars().take(40).collect();
                        return Err(ScmError::new(
                            self.code,
                            format!("the key \"{}\" appears twice in one object; which value is meant cannot be known", shown),
                        ));
                    }
                    self.skip_space();
                    if self.peek() != Some(b':') {
                        return self.err("expected :");
                    }
                    self.at += 1;
                    let v = self.value(depth + 1)?;
                    pairs.push((key, v));
                    self.skip_space();
                    match self.peek() {
                        Some(b',') => self.at += 1,
                        Some(b'}') => {
                            self.at += 1;
                            return Ok(Value::Obj(pairs));
                        }
                        _ => return self.err("expected , or }"),
                    }
                }
            }
            Some(b'-') | Some(b'0'..=b'9') => self.number(),
            Some(_) => self.err("unexpected character"),
        }
    }
    fn digits(&mut self) -> usize {
        let start = self.at;
        while matches!(self.peek(), Some(b'0'..=b'9')) {
            self.at += 1;
        }
        self.at - start
    }
    fn number(&mut self) -> Result<Value> {
        let start = self.at;
        if self.peek() == Some(b'-') {
            self.at += 1;
        }
        match self.peek() {
            Some(b'0') => self.at += 1,
            Some(b'1'..=b'9') => {
                self.digits();
            }
            _ => return self.err("a number needs a digit"),
        }
        if self.peek() == Some(b'.') {
            self.at += 1;
            if self.digits() == 0 {
                return self.err("a digit must follow the decimal point");
            }
        }
        if matches!(self.peek(), Some(b'e') | Some(b'E')) {
            self.at += 1;
            if matches!(self.peek(), Some(b'+') | Some(b'-')) {
                self.at += 1;
            }
            if self.digits() == 0 {
                return self.err("an exponent needs a digit");
            }
        }
        // Rust reads decimal text to the nearest double, ties to even, as ECMAScript requires.
        // A value too large becomes infinity here, exactly as JSON.parse("1e999") does; the
        // callers then refuse it by name (E_NON_FINITE, E_CANON).
        match self.text[start..self.at].parse::<f64>() {
            Ok(x) => Ok(Value::Num(x)),
            Err(_) => self.err("unreadable number"),
        }
    }
    fn hex4(&mut self) -> Result<u32> {
        if self.at + 4 > self.src.len() {
            return self.err("a \\u escape needs four hex digits");
        }
        let mut v = 0u32;
        for i in 0..4 {
            let d = match (self.src[self.at + i] as char).to_digit(16) {
                Some(d) => d,
                None => return self.err("a \\u escape needs four hex digits"),
            };
            v = v * 16 + d;
        }
        self.at += 4;
        Ok(v)
    }
    fn string(&mut self) -> Result<String> {
        self.at += 1; // the opening quote
        let mut out = String::new();
        loop {
            let start = self.at;
            while let Some(b) = self.peek() {
                if b == b'"' || b == b'\\' || b < 0x20 {
                    break;
                }
                self.at += 1;
            }
            out.push_str(&self.text[start..self.at]);
            match self.peek() {
                None => return self.err("a text is not closed"),
                Some(b'"') => {
                    self.at += 1;
                    return Ok(out);
                }
                Some(b'\\') => {
                    self.at += 1;
                    let esc = match self.peek() {
                        Some(b) => b,
                        None => return self.err("a text is not closed"),
                    };
                    self.at += 1;
                    match esc {
                        b'"' => out.push('"'),
                        b'\\' => out.push('\\'),
                        b'/' => out.push('/'),
                        b'b' => out.push('\u{08}'),
                        b'f' => out.push('\u{0c}'),
                        b'n' => out.push('\n'),
                        b'r' => out.push('\r'),
                        b't' => out.push('\t'),
                        b'u' => {
                            let hi = self.hex4()?;
                            let cp = if (0xd800..0xdc00).contains(&hi) {
                                if self.src[self.at..].starts_with(b"\\u") {
                                    self.at += 2;
                                    let lo = self.hex4()?;
                                    if (0xdc00..0xe000).contains(&lo) {
                                        0x10000 + ((hi - 0xd800) << 10) + (lo - 0xdc00)
                                    } else {
                                        return self.err("half of a surrogate pair cannot be held by this implementation");
                                    }
                                } else {
                                    return self.err("half of a surrogate pair cannot be held by this implementation");
                                }
                            } else if (0xdc00..0xe000).contains(&hi) {
                                return self.err("half of a surrogate pair cannot be held by this implementation");
                            } else {
                                hi
                            };
                            out.push(char::from_u32(cp).expect("a scalar value"));
                        }
                        _ => return self.err("unknown escape"),
                    }
                }
                Some(_) => return self.err("a control character inside a text"),
            }
        }
    }
}

/// Read JSON text that came from outside. Stricter than a plain reader in two ways, as the
/// JavaScript `parseJsonStrict` is: a leading byte-order mark is dropped, and an object that names
/// one key twice is refused. `err_code` is the code of a refusal.
pub fn parse_json_with(text: &str, err_code: &'static str) -> Result<Value> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut r = Reader { src: text.as_bytes(), text, at: 0, code: err_code, values: 0 };
    let v = r.value(0)?;
    r.skip_space();
    if r.at != r.src.len() {
        return r.err("text after the value");
    }
    Ok(v)
}

/// `parse_json_with` with the default code E_MANIFEST.
pub fn parse_json_strict(text: &str) -> Result<Value> {
    parse_json_with(text, code::MANIFEST)
}
