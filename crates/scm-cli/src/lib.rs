//! The file side of the Rust core: reading manifests and run folders, writing a run folder, and
//! verifying one. Everything that computes lives in scm-model and scm-kernel.
//!
//! Two programs use this: `scm-verify` (checks a run folder) and `scm-rs` (validate, run,
//! replay --verify, conform). Exit codes are the ones of `node scripts/scm.mjs`
//! (docs/CONTRACTS.md, section 10): 0 done; 1 verification mismatch; 2 rejected input (the code is
//! printed); 3 wrong usage; 4 the run ended invalid or incomplete.
//!
//! No clock is read anywhere here. meta.json holds machine facts only and is never digested.

use scm_kernel::conform::{self, Check};
use scm_kernel::registry::{run_manifest, run_states, run_validated, validate_manifest, Mismatch};
use scm_kernel::run::{RunResult, DIGEST_NAMES, LIST_NAMES};
use scm_model::digest::{digest_text, is_digest};
use scm_model::error::{code, ScmError};
use scm_model::json::{canonical_json, parse_json_strict, pretty_json, Value};
use scm_model::manifest::{model_digest, MAX_INPUTS_BYTES, MAX_MANIFEST_BYTES};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

pub const EXIT_OK: i32 = 0;
pub const EXIT_MISMATCH: i32 = 1;
pub const EXIT_REJECTED: i32 = 2;
pub const EXIT_USAGE: i32 = 3;
pub const EXIT_NOT_COMPLETE: i32 = 4;

/// Hard ceiling for any file read whole: twice the 32 MiB export bound of one job. The file size
/// is asked of the file system first, for every file this crate opens.
const MAX_READ_BYTES: u64 = 2 * 33554432;

pub const USAGE: &str = "usage:
  scm-rs validate <manifest.json> [--inputs <file>]
  scm-rs run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]
  scm-rs replay <dir | dir/manifest.json> --verify
  scm-rs states <manifest.json> [--inputs <file>] [--summary]
  scm-rs conform --fixtures <dir> [--reference <dir>] [--manifests <dir>] [--vectors <file>]
  scm-verify <dir | dir/manifest.json> [--files-only]";

/// Why a command stopped early.
#[derive(Debug)]
pub enum CliError {
    Usage(String),
    Rejected(ScmError),
    Io(String),
}

impl From<ScmError> for CliError {
    fn from(e: ScmError) -> CliError {
        CliError::Rejected(e)
    }
}

type Cli<T> = Result<T, CliError>;

fn reject<T>(code: &'static str, message: String) -> Cli<T> {
    Err(CliError::Rejected(ScmError::new(code, message)))
}

/// Read a text file whole. The size is asked of the file system first, so an oversize file is
/// refused without being read. Bytes that are not UTF-8 become U+FFFD and a leading byte-order
/// mark is dropped, as the JavaScript command line does.
pub fn read_text(path: &Path, what: &str, limit_bytes: Option<usize>, size_code: &'static str) -> Cli<String> {
    let meta = match fs::metadata(path) {
        Ok(m) if m.is_file() => m,
        _ => return reject(code::MANIFEST, format!("{} not found: {}", what, path.display())),
    };
    let limit = limit_bytes.map(|b| b as u64 * 4).unwrap_or(MAX_READ_BYTES);
    if meta.len() > limit {
        return reject(size_code, format!("{} is {} bytes, too large to be read (limit {}): {}", what, meta.len(), limit, path.display()));
    }
    let bytes = fs::read(path).map_err(|e| CliError::Io(format!("{}: {}", path.display(), e)))?;
    let text = String::from_utf8_lossy(&bytes).into_owned();
    Ok(text.strip_prefix('\u{feff}').map(str::to_string).unwrap_or(text))
}

pub fn read_json(path: &Path, what: &str, limit_bytes: Option<usize>, size_code: &'static str) -> Cli<Value> {
    let text = read_text(path, what, limit_bytes, size_code)?;
    match parse_json_strict(&text) {
        Ok(v) => Ok(v),
        Err(e) => reject(code::MANIFEST, format!("{}: {}: {}", what, e.message, path.display())),
    }
}

fn read_manifest(path: &Path) -> Cli<Value> {
    read_json(path, "manifest", Some(MAX_MANIFEST_BYTES), code::MANIFEST_SIZE)
}

fn read_inputs(path: &Path) -> Cli<Value> {
    read_json(path, "inputs file", Some(MAX_INPUTS_BYTES), code::INPUT_SIZE)
}

/// The inputs that belong to a manifest file: the named file; or `inputs.json` beside a file called
/// `manifest.json`; or `<name>.inputs.json`; or no inputs.
pub fn load_inputs_for(manifest_path: &Path, explicit: Option<&Path>) -> Cli<Option<Value>> {
    if let Some(p) = explicit {
        return read_inputs(p).map(Some);
    }
    let name = manifest_path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if name == "manifest.json" {
        let beside = manifest_path.with_file_name("inputs.json");
        if beside.exists() {
            return read_inputs(&beside).map(Some);
        }
    }
    if let Some(stem) = name.strip_suffix(".json") {
        let guess = manifest_path.with_file_name(format!("{}.inputs.json", stem));
        if guess.exists() {
            return read_inputs(&guess).map(Some);
        }
    }
    Ok(None)
}

/// Write a run folder: the seven files of `RunResult::files` and meta.json.
pub fn write_run(dir: &Path, result: &RunResult) -> Cli<()> {
    let io = |e: std::io::Error| CliError::Io(format!("{}: {}", dir.display(), e));
    fs::create_dir_all(dir).map_err(io)?;
    for (name, text) in result.files()? {
        fs::write(dir.join(name), text).map_err(io)?;
    }
    let meta = Value::obj(vec![
        ("note", Value::str("Machine facts. Never part of any digest. Written by the Rust core, which reads no clock.")),
        ("implementation", Value::str(scm_kernel::IMPLEMENTATION_REVISION)),
        ("kernelRevision", result.manifest.get("kernelRevision").cloned().unwrap_or(Value::Null)),
        ("platform", Value::str(std::env::consts::OS)),
        ("arch", Value::str(std::env::consts::ARCH)),
    ]);
    fs::write(dir.join("meta.json"), pretty_json(&meta)? + "\n").map_err(io)?;
    Ok(())
}

/// What a verification found.
#[derive(Debug, Clone)]
pub struct Verification {
    pub mismatches: Vec<Mismatch>,
    /// The digests of the rerun (None for a files-only check).
    pub digests: Option<Value>,
    pub status: String,
}

/// The six files of a run folder that result.json lists under `artifacts`, in the order written.
pub const RUN_FILES: [&str; 6] = ["manifest.json", "inputs.json", "trace.jsonl", "observations.jsonl", "events.jsonl", "annotations.jsonl"];
/// result.json is a summary of a few thousand bytes. Anything far larger is not one.
const MAX_RESULT_BYTES: u64 = 1048576;

/// Why a file of a run folder cannot be read, or None. Only a regular file is opened: a link is
/// not followed, and a folder or a device is not a file of a run.
fn not_a_plain_file(path: &Path) -> Option<&'static str> {
    match fs::symlink_metadata(path) {
        Err(_) => Some("file missing"),
        Ok(m) if !m.file_type().is_file() => Some("not a regular file (a link, a folder or a device is not read)"),
        Ok(_) => None,
    }
}

/// The digest of a file's text, as the JavaScript command line computes it. Err holds the reason
/// the file could not be digested; a reason is never compared with a stored digest.
fn file_digest(path: &Path) -> Result<String, String> {
    if let Some(why) = not_a_plain_file(path) {
        return Err(why.to_string());
    }
    let size = fs::symlink_metadata(path).map(|m| m.len()).unwrap_or(u64::MAX);
    if size > MAX_READ_BYTES {
        return Err(format!("{} bytes, larger than any file of a run (limit {}); not read", size, MAX_READ_BYTES));
    }
    match fs::read(path) {
        Ok(bytes) => Ok(digest_text(&String::from_utf8_lossy(&bytes))),
        Err(_) => Err("file cannot be read".to_string()),
    }
}

/// Read one of the three JSON files of a run folder. Only a regular file is opened.
fn read_run_json(path: &Path, what: &str, limit: u64, size_code: &'static str) -> Cli<Value> {
    if let Some(why) = not_a_plain_file(path) {
        return reject(code::MANIFEST, format!("{} not found: {}: {}", what, why, path.display()));
    }
    let size = fs::symlink_metadata(path).map(|m| m.len()).unwrap_or(u64::MAX);
    if size > limit {
        return reject(size_code, format!("{} is {} bytes, too large to be read (limit {}): {}", what, size, limit, path.display()));
    }
    read_json(path, what, None, size_code)
}

/// What JavaScript calls falsy, for the one place where the reference tests `!stored.digests`.
fn falsy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) | Some(Value::Bool(false)) => true,
        Some(Value::Num(x)) => *x == 0.0 || x.is_nan(),
        Some(Value::Str(s)) => s.is_empty(),
        _ => false,
    }
}

fn shown(v: Option<&Value>) -> String {
    match v {
        None => "(absent)".to_string(),
        Some(Value::Str(s)) => s.chars().take(200).collect(),
        Some(other) => format!("(not text: {})", other.kind()),
    }
}

/// Check a run folder (or the manifest.json inside one).
///
/// Always:
///   - the manifest is the one result.json describes (model digest);
///   - result.json names all five digests, each as `sha256:` + 64 hex, and no other;
///   - `artifacts` names exactly the six files of a run, each with a digest of that form;
///   - each of the six files is a regular file in the folder and has its recorded digest.
///
/// Unless `files_only`: the run is made again from manifest.json and inputs.json and must give the
/// same five digests, the same status, the same six files and every other field of result.json,
/// so a hand edit of the summary is a mismatch.
///
/// `files_only` is for a folder whose law this core does not run whole (the continuous laws, of
/// which it builds the states and not the measures): it says
/// the files are intact and nothing about whether the run can be reproduced.
///
/// A file that is missing, is not a regular file or is too large is always a mismatch, whatever
/// result.json holds for it. No file outside the six (and result.json) is opened.
pub fn verify_run(given: &Path, files_only: bool) -> Cli<Verification> {
    let dir: PathBuf = if given.is_dir() { given.to_path_buf() } else { given.parent().map(Path::to_path_buf).unwrap_or_default() };
    let manifest_path = if given.is_dir() { given.join("manifest.json") } else { given.to_path_buf() };
    let manifest = read_run_json(&manifest_path, "manifest", MAX_MANIFEST_BYTES as u64 * 4, code::MANIFEST_SIZE)?;
    let inputs = read_run_json(&dir.join("inputs.json"), "inputs.json", MAX_INPUTS_BYTES as u64 * 4, code::INPUT_SIZE)?;
    let stored = read_run_json(&dir.join("result.json"), "result.json", MAX_RESULT_BYTES, code::MANIFEST_SIZE)?;
    if falsy(stored.get("digests")) {
        return reject(code::MANIFEST, "result.json has no digests to verify against".to_string());
    }
    let mut mismatches = Vec::new();
    let mut differ = |artifact: String, expected: String, actual: String| mismatches.push(Mismatch { artifact, expected, actual });

    let md = model_digest(&manifest)?;
    if stored.get("modelDigest").and_then(Value::as_str) != Some(md.as_str()) {
        differ("manifest".into(), shown(stored.get("modelDigest")), md);
    }

    // The form of what result.json records, before anything is compared with it.
    let no_pairs: Vec<(String, Value)> = Vec::new();
    let stored_digests = match stored.get("digests") {
        Some(Value::Obj(pairs)) => pairs,
        other => {
            differ("none".into(), "at least one digest to compare".into(), format!("digests is not an object ({})", other.map(Value::kind).unwrap_or("absent")));
            &no_pairs
        }
    };
    let stored_digest = |name: &str| stored_digests.iter().rev().find(|(k, _)| k == name).map(|(_, v)| v);
    for name in DIGEST_NAMES {
        if !stored_digest(name).and_then(Value::as_str).map(is_digest).unwrap_or(false) {
            differ(format!("result.json digest \"{}\"", name), shown(stored_digest(name)), "every one of the five digests must be recorded as sha256:<64 hex>".into());
        }
    }
    for (k, _) in stored_digests.iter().take(32) {
        if !DIGEST_NAMES.contains(&k.as_str()) {
            differ(format!("result.json digest \"{}\"", k.chars().take(40).collect::<String>()), "not one of the five digests".into(), "present in the stored file".into());
        }
    }
    let stored_artifacts = match stored.get("artifacts") {
        Some(Value::Obj(pairs)) => pairs,
        other => {
            differ("result.json field \"artifacts\"".into(), shown(other), "must be an object that names the six files of the run".into());
            &no_pairs
        }
    };
    let stored_artifact = |name: &str| stored_artifacts.iter().rev().find(|(k, _)| k == name).map(|(_, v)| v);
    for (k, _) in stored_artifacts.iter().take(32) {
        if !RUN_FILES.contains(&k.as_str()) {
            // Never opened: only the six known names are files of a run.
            differ(format!("{} (artifact)", k.chars().take(40).collect::<String>()), "not one of the six files of a run".into(), "named in the stored file; not opened".into());
        }
    }

    let mut digests = None;
    let mut status = shown(stored.get("status"));
    let mut rerun_files: Option<Vec<(String, String)>> = None;
    if !files_only {
        let result = run_manifest(&manifest, Some(&inputs))?;
        for name in DIGEST_NAMES {
            let actual = result.digests.get(name).unwrap();
            if stored_digest(name).and_then(Value::as_str) != Some(actual) {
                differ(name.to_string(), shown(stored_digest(name)), actual.to_string());
            }
        }
        if stored.get("status").and_then(Value::as_str) != Some(result.status) {
            differ("status".into(), shown(stored.get("status")), result.status.to_string());
        }
        // The summary in result.json is not under any of the five digests, so each of its fields is
        // compared with the rerun directly.
        let rerun = result.summary();
        let cut = |s: String| s.chars().take(200).collect::<String>();
        for (k, want) in rerun.as_object().unwrap() {
            if k == "digests" || k == "status" {
                continue;
            }
            let want = canonical_json(want)?;
            let have = match stored.get(k) {
                Some(v) => canonical_json(v)?,
                None => "missing".to_string(),
            };
            if want != have {
                differ(format!("result.json field \"{}\"", k), cut(have), cut(want));
            }
        }
        for (k, _) in stored.as_object().map(|o| o.iter().take(64)).into_iter().flatten() {
            if rerun.get(k).is_none() && k != "artifacts" {
                differ(format!("result.json field \"{}\"", k.chars().take(40).collect::<String>()), "not present in a rerun".into(), "present in the stored file".into());
            }
        }
        status = result.status.to_string();
        digests = Some(result.digests.to_value());
        rerun_files = Some(result.files()?);
    }

    // The files on disk must be the ones the result describes.
    for name in LIST_NAMES {
        let file = format!("{}.jsonl", name);
        match file_digest(&dir.join(&file)) {
            Ok(actual) => {
                if stored_digest(name).and_then(Value::as_str) != Some(actual.as_str()) {
                    differ(format!("{} (file)", file), shown(stored_digest(name)), actual);
                }
            }
            Err(why) => differ(format!("{} (file)", file), shown(stored_digest(name)), why),
        }
    }
    for name in RUN_FILES {
        let recorded = stored_artifact(name);
        if !recorded.and_then(Value::as_str).map(is_digest).unwrap_or(false) {
            differ(format!("{} (artifact)", name), shown(recorded), "every one of the six files must be recorded as sha256:<64 hex>".into());
        }
        match file_digest(&dir.join(name)) {
            Ok(actual) => {
                if recorded.and_then(Value::as_str) != Some(actual.as_str()) {
                    differ(format!("{} (artifact)", name), shown(recorded), actual);
                }
            }
            Err(why) => differ(format!("{} (artifact)", name), shown(recorded), why),
        }
        // A rerun writes this file with these bytes; the record must be of those bytes.
        if let Some(files) = &rerun_files {
            let fresh = files.iter().find(|(n, _)| n == name).map(|(_, text)| digest_text(text)).unwrap_or_default();
            if recorded.and_then(Value::as_str) != Some(fresh.as_str()) {
                differ(format!("{} (artifact, against the rerun)", name), shown(recorded), fresh);
            }
        }
    }
    // One fault can be seen by several checks; each line is reported once.
    let mut unique: Vec<Mismatch> = Vec::new();
    for m in mismatches {
        if !unique.contains(&m) {
            unique.push(m);
        }
    }
    Ok(Verification { mismatches: unique, digests, status })
}

struct Args {
    positional: Vec<String>,
    values: Vec<(String, String)>,
    bare: Vec<String>,
}

impl Args {
    fn value(&self, name: &str) -> Option<&str> {
        self.values.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str())
    }
    fn has(&self, name: &str) -> bool {
        self.bare.iter().any(|b| b == name)
    }
}

fn parse_args(argv: &[String], with_value: &[&str], bare: &[&str]) -> Cli<Args> {
    let mut out = Args { positional: Vec::new(), values: Vec::new(), bare: Vec::new() };
    let mut i = 0;
    while i < argv.len() {
        match argv[i].strip_prefix("--") {
            Some(name) if bare.contains(&name) => out.bare.push(name.to_string()),
            Some(name) if with_value.contains(&name) => {
                if i + 1 >= argv.len() {
                    return Err(CliError::Usage(format!("--{} needs a value", name)));
                }
                out.values.push((name.to_string(), argv[i + 1].clone()));
                i += 1;
            }
            Some(name) => return Err(CliError::Usage(format!("unknown option --{}", name))),
            None => out.positional.push(argv[i].clone()),
        }
        i += 1;
    }
    Ok(out)
}

fn line(out: &mut dyn Write, text: &str) {
    let _ = writeln!(out, "{}", text);
}

fn pad(name: &str) -> String {
    format!("{:<13}", name)
}

fn cmd_validate(argv: &[String], out: &mut dyn Write) -> Cli<i32> {
    let args = parse_args(argv, &["inputs"], &[])?;
    if args.positional.len() != 1 {
        return Err(CliError::Usage("validate takes one manifest file".into()));
    }
    let path = Path::new(&args.positional[0]);
    let manifest = read_manifest(path)?;
    let inputs = load_inputs_for(path, args.value("inputs").map(Path::new))?;
    let checked = validate_manifest(&manifest, inputs.as_ref())?;
    let m = checked.manifest();
    let text = |k: &str| m.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    line(out, "valid");
    line(out, &format!("  model     {}", text("modelId")));
    line(out, &format!("  law       {} {} ({})", text("lawId"), text("lawVersion"), text("numericMode")));
    line(out, &format!("  ticks     {}", m.get("maxTicks").and_then(Value::as_whole).unwrap_or(0)));
    line(out, &format!("  inputs    {} event(s)", checked.inputs().get("events").and_then(Value::as_array).map(Vec::len).unwrap_or(0)));
    line(out, &format!("  model digest     {}", model_digest(m)?));
    line(out, &format!("  topology digest  {}", text("topologyDigest")));
    line(out, &format!("  input digest     {}", text("inputDigest")));
    let protocol = m.get("protocolDigest").and_then(Value::as_str).map(str::to_string).unwrap_or_else(|| "none (protocol not frozen)".into());
    line(out, &format!("  protocol digest  {}", protocol));
    line(out, "  The Rust core does not know the protocol files. Whether this is a planned run of a protocol is said by: node scripts/scm.mjs model validate");
    Ok(EXIT_OK)
}

fn cmd_run(argv: &[String], out: &mut dyn Write) -> Cli<i32> {
    let args = parse_args(argv, &["manifest", "inputs", "out"], &["force"])?;
    let (manifest_path, dir) = match (args.value("manifest"), args.value("out")) {
        (Some(m), Some(o)) if args.positional.is_empty() => (Path::new(m), Path::new(o)),
        _ => return Err(CliError::Usage("run needs --manifest <file> and --out <dir>".into())),
    };
    let occupied = fs::read_dir(dir).map(|mut d| d.next().is_some()).unwrap_or(false);
    if occupied && !args.has("force") {
        return Err(CliError::Usage(format!("the folder {} exists and is not empty; pass --force to write into it", dir.display())));
    }
    let manifest = read_manifest(manifest_path)?;
    let inputs = load_inputs_for(manifest_path, args.value("inputs").map(Path::new))?;
    let checked = validate_manifest(&manifest, inputs.as_ref())?; // refuses before anything runs or is written
    let result = run_validated(checked)?;
    write_run(dir, &result)?;
    line(out, &format!("{}{}", result.status, if result.reason.is_empty() { String::new() } else { format!(": {}", result.reason) }));
    line(out, &format!("  run       {}", result.run_id));
    line(out, &format!("  ticks     {} of {}", result.ticks, result.manifest.get("maxTicks").and_then(Value::as_whole).unwrap_or(0)));
    for (k, v) in result.digests.to_value().as_object().unwrap() {
        line(out, &format!("  {}{}", pad(k), v.as_str().unwrap_or("")));
    }
    line(out, &format!("  written to {}", dir.display()));
    line(out, "  Written by the Rust core. Agreement with the JavaScript kernel is reproducibility evidence only.");
    Ok(if result.status == "complete" { EXIT_OK } else { EXIT_NOT_COMPLETE })
}

/// `states`: step a manifest of a continuous law and print the state of every tick as one JSON line
/// (the seven values and the drive as bit patterns, as the reference kernel records them: a minus
/// zero is shown as plus zero; and the state digest), then one closing line.
/// With --summary only the closing line. Nothing is written to disk. It is not a run folder: the
/// measures of the law are not built in this core.
fn cmd_states(argv: &[String], out: &mut dyn Write) -> Cli<i32> {
    let args = parse_args(argv, &["inputs"], &["summary"])?;
    if args.positional.len() != 1 {
        return Err(CliError::Usage("states takes one manifest file".into()));
    }
    let path = Path::new(&args.positional[0]);
    let manifest = read_manifest(path)?;
    let inputs = load_inputs_for(path, args.value("inputs").map(Path::new))?;
    let checked = validate_manifest(&manifest, inputs.as_ref())?; // refuses before anything is stepped
    let run = run_states(checked)?;
    let bits = |v: &[f64; 7]| Value::Arr(v.iter().map(|x| Value::str(scm_kernel::flow::recorded_bits_hex(*x))).collect());
    if !args.has("summary") {
        for (tick, state) in run.states.iter().enumerate() {
            let record = Value::obj(vec![
                ("tick", Value::int(tick as i64)),
                (run.state_key, bits(&state.y)),
                ("u", bits(&state.u)),
                ("stateDigest", Value::str(run.state_digests[tick].clone())),
            ]);
            line(out, &canonical_json(&record)?);
        }
    }
    let closing = Value::obj(vec![
        ("law", Value::str(run.law_id)),
        ("status", Value::str(run.status)),
        ("fatal", run.fatal.map(|f| Value::str(f.as_str())).unwrap_or(Value::Null)),
        ("ticks", Value::int(run.ticks as i64)),
        ("runId", Value::str(run.run_id.clone())),
        ("finalState", Value::str(run.final_state.clone())),
        ("trace", run.trace_digest.clone().map(Value::str).unwrap_or(Value::Null)),
        ("implementation", Value::str(scm_kernel::IMPLEMENTATION_REVISION)),
        ("note", Value::str("states only: no observations, events or annotations are made by the Rust core")),
    ]);
    line(out, &canonical_json(&closing)?);
    Ok(if run.status == "complete" { EXIT_OK } else { EXIT_NOT_COMPLETE })
}

fn report_verification(v: &Verification, files_only: bool, out: &mut dyn Write) -> i32 {
    if v.mismatches.is_empty() {
        if files_only {
            line(out, "files intact: the manifest and the six files of the run match the digests in result.json");
            line(out, "  NOT checked: whether a rerun gives the same digests (--files-only makes no rerun)");
            line(out, "  NOT checked: status, ticks, metrics, validity and the other summary fields of result.json; they are under no digest");
            line(out, &format!("  {}{} (as stored in result.json, not checked)", pad("status"), v.status));
            return EXIT_OK;
        } else {
            line(out, "verified: the rerun gives the same five digests, the stored files match them, and every field of result.json matches the rerun");
            if let Some(Value::Obj(d)) = &v.digests {
                for (k, digest) in d {
                    line(out, &format!("  {}{}", pad(k), digest.as_str().unwrap_or("")));
                }
            }
        }
        line(out, &format!("  {}{}", pad("status"), v.status));
        return EXIT_OK;
    }
    line(out, "MISMATCH");
    for m in &v.mismatches {
        line(out, &format!("  {}\n    expected {}\n    actual   {}", m.artifact, m.expected, m.actual));
    }
    EXIT_MISMATCH
}

fn cmd_replay(argv: &[String], out: &mut dyn Write) -> Cli<i32> {
    let args = parse_args(argv, &[], &["verify"])?;
    if args.positional.len() != 1 {
        return Err(CliError::Usage("replay takes one <dir>/manifest.json (or the run folder itself)".into()));
    }
    if !args.has("verify") {
        return Err(CliError::Usage("replay needs --verify (it is the only mode)".into()));
    }
    let v = verify_run(Path::new(&args.positional[0]), false)?;
    Ok(report_verification(&v, false, out))
}

fn cmd_verify(argv: &[String], out: &mut dyn Write) -> Cli<i32> {
    let args = parse_args(argv, &[], &["files-only"])?;
    if args.positional.len() != 1 {
        return Err(CliError::Usage("scm-verify takes one run folder (or the manifest.json inside it)".into()));
    }
    let files_only = args.has("files-only");
    let v = verify_run(Path::new(&args.positional[0]), files_only)?;
    Ok(report_verification(&v, files_only, out))
}

fn cmd_conform(argv: &[String], out: &mut dyn Write) -> Cli<i32> {
    let args = parse_args(argv, &["fixtures", "reference", "manifests", "vectors"], &[])?;
    if !args.positional.is_empty() || args.value("fixtures").is_none() {
        return Err(CliError::Usage("conform needs --fixtures <dir with the oracle's e0-*.json>".into()));
    }
    let mut checks: Vec<Check> = Vec::new();
    let mut not_run: Vec<String> = Vec::new();
    let mut add = |r: Result<Vec<Check>, String>, what: &str| match r {
        Ok(list) => checks.extend(list),
        Err(e) => not_run.push(format!("{}: {}", what, e)),
    };
    add(conform::check_oracle_fixtures(Path::new(args.value("fixtures").unwrap())), "oracle fixtures");
    add(Ok(scm_kernel::e0::self_check().into_iter().map(|(name, pass, detail)| Check { name, pass, detail }).collect()), "self-check");
    let reference = args.value("reference").map(Path::new);
    let vectors = args.value("vectors").map(PathBuf::from).or(reference.map(|r| r.join("float-format-vectors.json")));
    match &vectors {
        Some(v) => add(conform::check_float_vectors(v).map(|c| vec![c]), "number text"),
        None => add(Err("no --reference or --vectors given".into()), "number text"),
    }
    match reference {
        Some(r) => add(conform::check_js_conformance(&r.join("js-conformance.json")), "answers of the JavaScript kernel"),
        None => add(Err("no --reference given".into()), "answers of the JavaScript kernel"),
    }
    match (reference, args.value("manifests")) {
        (Some(r), Some(m)) => add(conform::check_runs(Path::new(m), &r.join("e0-run-digests.json")), "run digests"),
        _ => add(Err("needs --reference and --manifests".into()), "run digests"),
    }
    let failed = checks.iter().filter(|c| !c.pass).count();
    for c in &checks {
        line(out, &format!("{}  {}  {}", if c.pass { "pass" } else { "FAIL" }, c.name, c.detail));
    }
    for n in &not_run {
        line(out, &format!("NOT RUN  {}", n));
    }
    line(out, &format!("{} checks: {} passed, {} failed, {} group(s) not run", checks.len(), checks.len() - failed, failed, not_run.len()));
    Ok(if failed > 0 {
        EXIT_MISMATCH
    } else if !not_run.is_empty() {
        EXIT_NOT_COMPLETE
    } else {
        EXIT_OK
    })
}

fn finish(result: Cli<i32>, out: &mut dyn Write) -> i32 {
    match result {
        Ok(exit) => exit,
        Err(CliError::Usage(message)) => {
            line(out, &message);
            line(out, USAGE);
            EXIT_USAGE
        }
        Err(CliError::Rejected(e)) => {
            line(out, &format!("rejected: {}", e));
            EXIT_REJECTED
        }
        Err(CliError::Io(message)) => {
            line(out, &format!("file error: {}", message));
            EXIT_REJECTED
        }
    }
}

/// `scm-rs`: validate, run, replay --verify, conform. Returns the exit code.
pub fn main_scm_rs(argv: &[String], out: &mut dyn Write) -> i32 {
    let result = match argv.first().map(String::as_str) {
        Some("validate") => cmd_validate(&argv[1..], out),
        Some("run") => cmd_run(&argv[1..], out),
        Some("replay") => cmd_replay(&argv[1..], out),
        Some("states") => cmd_states(&argv[1..], out),
        Some("conform") => cmd_conform(&argv[1..], out),
        Some("help") | Some("--help") | Some("-h") => {
            line(out, USAGE);
            Ok(EXIT_OK)
        }
        Some(other) => Err(CliError::Usage(format!("unknown command {}", other))),
        None => Err(CliError::Usage("no command given".into())),
    };
    finish(result, out)
}

/// `scm-verify`: check one run folder. Returns the exit code.
pub fn main_scm_verify(argv: &[String], out: &mut dyn Write) -> i32 {
    if matches!(argv.first().map(String::as_str), Some("help") | Some("--help") | Some("-h")) {
        line(out, USAGE);
        return EXIT_OK;
    }
    let result = cmd_verify(argv, out);
    finish(result, out)
}
