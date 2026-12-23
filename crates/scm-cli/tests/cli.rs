//! The two programs, driven through their library entry points. Run folders are written under the
//! build's own temporary folder (inside crates/target), never into the repository's tracked tree.

use scm_cli::*;
use std::fs;
use std::path::{Path, PathBuf};

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..")
}
fn manifests() -> PathBuf {
    repo().join("experiments").join("manifests")
}
fn scratch(name: &str) -> PathBuf {
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = fs::remove_dir_all(&dir);
    dir
}
fn s(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}
fn rs(args: &[&str]) -> (i32, String) {
    let argv: Vec<String> = args.iter().map(|a| a.to_string()).collect();
    let mut out = Vec::new();
    let code = main_scm_rs(&argv, &mut out);
    (code, String::from_utf8(out).unwrap())
}
fn verify(args: &[&str]) -> (i32, String) {
    let argv: Vec<String> = args.iter().map(|a| a.to_string()).collect();
    let mut out = Vec::new();
    let code = main_scm_verify(&argv, &mut out);
    (code, String::from_utf8(out).unwrap())
}
fn exact_manifests() -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = fs::read_dir(manifests())
        .expect("experiments/manifests")
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            let name = p.file_name().unwrap().to_string_lossy().into_owned();
            name.ends_with(".json") && !name.ends_with(".inputs.json") && fs::read_to_string(p).map(|t| t.contains("\"scm.e0.fano-fold\"")).unwrap_or(false)
        })
        .collect();
    list.sort();
    list
}

#[test]
fn every_exact_law_manifest_runs_and_its_folder_verifies() {
    let list = exact_manifests();
    assert!(list.len() >= 8, "only {} exact-law manifests found", list.len());
    for manifest in list {
        let name = manifest.file_stem().unwrap().to_string_lossy().into_owned();
        let dir = scratch(&format!("run-{}", name));
        let (code, out) = rs(&["run", "--manifest", &s(&manifest), "--out", &s(&dir)]);
        assert_eq!(code, EXIT_OK, "{}", out);
        assert!(out.starts_with("complete"), "{}", out);
        for file in ["manifest.json", "inputs.json", "trace.jsonl", "observations.jsonl", "events.jsonl", "annotations.jsonl", "result.json", "meta.json"] {
            assert!(dir.join(file).is_file(), "{} missing for {}", file, name);
        }
        let (code, out) = verify(&[&s(&dir)]);
        assert_eq!(code, EXIT_OK, "{}", out);
        assert!(out.starts_with("verified"), "{}", out);
        let (code, _) = verify(&[&s(&dir.join("manifest.json"))]);
        assert_eq!(code, EXIT_OK);
        let (code, _) = rs(&["replay", &s(&dir), "--verify"]);
        assert_eq!(code, EXIT_OK);
        let (code, out) = verify(&[&s(&dir), "--files-only"]);
        assert_eq!(code, EXIT_OK, "{}", out);
        assert!(out.contains("NOT checked"), "{}", out);
        // A second run into the same folder is refused without --force, and with it gives the same bytes.
        let before = fs::read(dir.join("result.json")).unwrap();
        let (code, _) = rs(&["run", "--manifest", &s(&manifest), "--out", &s(&dir)]);
        assert_eq!(code, EXIT_USAGE);
        let (code, _) = rs(&["run", "--manifest", &s(&manifest), "--out", &s(&dir), "--force"]);
        assert_eq!(code, EXIT_OK);
        assert_eq!(before, fs::read(dir.join("result.json")).unwrap());
    }
}

#[test]
fn a_changed_run_folder_is_a_mismatch() {
    let manifest = manifests().join("fano-f-then-g.json");
    let fresh = |name: &str| {
        let dir = scratch(name);
        assert_eq!(rs(&["run", "--manifest", &s(&manifest), "--out", &s(&dir)]).0, EXIT_OK);
        dir
    };
    let edit = |dir: &Path, file: &str, from: &str, to: &str| {
        let text = fs::read_to_string(dir.join(file)).unwrap();
        assert!(text.contains(from), "{} does not hold {}", file, from);
        fs::write(dir.join(file), text.replacen(from, to, 1)).unwrap();
    };

    let dir = fresh("tamper-trace");
    edit(&dir, "trace.jsonl", "1111001", "1111000");
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.contains("trace.jsonl (file)"), "{}", out);
    assert_eq!(verify(&[&s(&dir), "--files-only"]).0, EXIT_MISMATCH);

    let dir = fresh("tamper-summary");
    edit(&dir, "result.json", "\"finalWeight\": 5", "\"finalWeight\": 6");
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.contains("result.json field \"metrics\""), "{}", out);
    // The files are still the recorded ones, so the weaker check passes and says what it did not check.
    assert_eq!(verify(&[&s(&dir), "--files-only"]).0, EXIT_OK);

    let dir = fresh("tamper-digest");
    let text = fs::read_to_string(dir.join("result.json")).unwrap();
    let at = text.find("\"events\": \"sha256:").unwrap() + "\"events\": \"sha256:".len();
    let mut bytes = text.into_bytes();
    bytes[at] = if bytes[at] == b'0' { b'1' } else { b'0' };
    fs::write(dir.join("result.json"), bytes).unwrap();
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.contains("  events\n") && out.contains("events.jsonl (file)"), "{}", out);

    let dir = fresh("tamper-inputs");
    edit(&dir, "inputs.json", "\"c\":7", "\"c\":4");
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_REJECTED, "{}", out);
    assert!(out.contains("E_INPUT"), "{}", out);

    let dir = fresh("tamper-manifest");
    edit(&dir, "manifest.json", "\"modelId\":\"fano-f-then-g\"", "\"modelId\":\"fano-f-then-x\"");
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.contains("  manifest\n"), "{}", out);

    let dir = fresh("tamper-extra-field");
    edit(&dir, "result.json", "\"status\": \"complete\",", "\"status\": \"complete\",\n  \"note\": \"added by hand\",");
    assert_eq!(verify(&[&s(&dir)]).0, EXIT_MISMATCH);

    let dir = fresh("tamper-missing-file");
    fs::remove_file(dir.join("annotations.jsonl")).unwrap();
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.contains("file missing"), "{}", out);
    assert_eq!(verify(&[&s(&dir), "--files-only"]).0, EXIT_MISMATCH);
}

#[test]
fn refusals_and_usage_have_their_exit_codes() {
    assert_eq!(rs(&[]).0, EXIT_USAGE);
    assert_eq!(rs(&["dance"]).0, EXIT_USAGE);
    assert_eq!(rs(&["run", "--manifest", "x.json"]).0, EXIT_USAGE);
    assert_eq!(rs(&["replay", "somewhere"]).0, EXIT_USAGE);
    assert_eq!(rs(&["validate", "a", "b"]).0, EXIT_USAGE);
    assert_eq!(rs(&["validate", "--bogus"]).0, EXIT_USAGE);
    assert_eq!(verify(&[]).0, EXIT_USAGE);
    let (code, out) = rs(&["validate", &s(&manifests().join("no-such-manifest.json"))]);
    assert_eq!(code, EXIT_REJECTED);
    assert!(out.contains("E_MANIFEST"), "{}", out);
    let (code, out) = verify(&[&s(&scratch("no-such-run"))]);
    assert_eq!(code, EXIT_REJECTED, "{}", out);

    let (code, out) = rs(&["validate", &s(&manifests().join("fano-discrete.json"))]);
    assert_eq!(code, EXIT_OK, "{}", out);
    assert!(out.contains("24 event(s)") && out.contains("sha256:cdc498b8760cf88a421d55243db12484329f8de0e0df8c48f4ac0d1ff744a077"), "{}", out);
    // The inputs of another manifest: refused before anything runs, and nothing is written.
    let dir = scratch("refused-run");
    let (code, out) = rs(&["run", "--manifest", &s(&manifests().join("fano-idle.json")), "--inputs", &s(&manifests().join("fano-f-then-g.inputs.json")), "--out", &s(&dir)]);
    assert_eq!(code, EXIT_REJECTED, "{}", out);
    assert!(out.contains("E_DIGEST_MISMATCH"), "{}", out);
    assert!(!dir.exists());
}

#[test]
fn a_continuous_law_gives_states_and_no_run_folder() {
    // A manifest of a continuous law with a development seed is valid. A run folder is not made:
    // the observer of the law is not built in the Rust core. Nothing is written.
    let dir = scratch("continuous");
    let (code, out) = rs(&["run", "--manifest", &s(&manifests().join("e1-fano.json")), "--out", &s(&dir)]);
    assert_eq!(code, EXIT_REJECTED, "{}", out);
    assert!(out.contains("E_NOT_IMPLEMENTED"), "{}", out);
    assert!(!dir.exists());
    let (code, out) = rs(&["validate", &s(&manifests().join("e2-fano-symmetric.json"))]);
    assert_eq!(code, EXIT_OK, "{}", out);
    assert!(out.starts_with("valid") && out.contains("scm.e2.phase 0.1.0 (f64-reference)"), "{}", out);
    // States: one line for each tick 0..maxTicks and a closing line. The digests are compared with
    // the JavaScript kernel in scm-kernel/tests/laws.rs.
    let (code, out) = rs(&["states", &s(&manifests().join("e1-fano.json"))]);
    assert_eq!(code, EXIT_OK, "{}", out.lines().last().unwrap_or(""));
    let lines: Vec<&str> = out.lines().collect();
    assert_eq!(lines.len(), 2002);
    assert!(lines[0].starts_with("{\"stateDigest\":\"sha256:") && lines[0].contains("\"tick\":0,") && lines[0].contains("\"x\":[\""), "{}", lines[0]);
    assert!(lines[2001].contains("\"status\":\"complete\"") && lines[2001].contains("\"ticks\":2000") && lines[2001].contains("states only"), "{}", lines[2001]);
    let (code, out) = rs(&["states", "--summary", &s(&manifests().join("e2-fano-symmetric.json"))]);
    assert_eq!((code, out.lines().count()), (EXIT_OK, 1), "{}", out);
    // The exact law is run whole; states is not for it.
    let (code, out) = rs(&["states", &s(&manifests().join("fano-idle.json"))]);
    assert_eq!(code, EXIT_REJECTED, "{}", out);
    assert!(out.contains("E_NOT_IMPLEMENTED"), "{}", out);
}

#[test]
fn conform_passes_with_everything_and_says_what_was_not_run() {
    let fixtures = repo().join("experiments").join("fixtures");
    let reference = repo().join("crates").join("fixtures");
    let (code, out) = rs(&["conform", "--fixtures", &s(&fixtures), "--reference", &s(&reference), "--manifests", &s(&manifests())]);
    assert_eq!(code, EXIT_OK, "{}", out);
    assert!(!out.contains("FAIL") && !out.contains("NOT RUN"), "{}", out);
    assert!(out.contains("pass  onestep") && out.contains("pass  run-list") && out.contains("pass  number-text"), "{}", out);
    // Without the reference files the oracle checks still pass, and the rest is named as not run: exit 4, never 0.
    let (code, out) = rs(&["conform", "--fixtures", &s(&fixtures)]);
    assert_eq!(code, EXIT_NOT_COMPLETE, "{}", out);
    assert!(out.contains("NOT RUN  run digests") && out.contains("NOT RUN  number text"), "{}", out);
    // Without the oracle's files nothing is called a pass.
    let (code, out) = rs(&["conform", "--fixtures", &s(&scratch("no-fixtures")), "--reference", &s(&reference), "--manifests", &s(&manifests())]);
    assert_eq!(code, EXIT_NOT_COMPLETE, "{}", out);
    assert!(out.contains("NOT RUN  oracle fixtures: oracle fixture missing: run python tools/oracle/oracle.py"), "{}", out);
}

// ---------------------------------------------------------------------------------------------
// Regressions from the review of stage 12. Each test names the fault it guards against.

use scm_model::digest::digest_text;
use scm_model::json::{canonical_json, parse_json_strict, pretty_json, Value};

fn fresh_run(name: &str) -> PathBuf {
    let dir = scratch(name);
    let manifest = manifests().join("fano-f-then-g.json");
    assert_eq!(rs(&["run", "--manifest", &s(&manifest), "--out", &s(&dir)]).0, EXIT_OK);
    dir
}
fn read_result(dir: &Path) -> Vec<(String, Value)> {
    parse_json_strict(&fs::read_to_string(dir.join("result.json")).unwrap()).unwrap().as_object().unwrap().clone()
}
fn write_result(dir: &Path, pairs: Vec<(String, Value)>) {
    fs::write(dir.join("result.json"), pretty_json(&Value::Obj(pairs)).unwrap() + "\n").unwrap();
}
fn set(pairs: &mut Vec<(String, Value)>, key: &str, value: Value) {
    match pairs.iter_mut().find(|(k, _)| k == key) {
        Some(slot) => slot.1 = value,
        None => pairs.push((key.to_string(), value)),
    }
}
fn child(pairs: &[(String, Value)], key: &str) -> Vec<(String, Value)> {
    pairs.iter().find(|(k, _)| k == key).unwrap().1.as_object().unwrap().clone()
}
/// Both programs and both modes must call the folder a mismatch.
fn all_say_mismatch(dir: &Path, what: &str) {
    for (how, (code, out)) in [
        ("scm-verify", verify(&[&s(dir)])),
        ("scm-verify --files-only", verify(&[&s(dir), "--files-only"])),
        ("scm-rs replay --verify", rs(&["replay", &s(dir), "--verify"])),
    ] {
        assert_eq!(code, EXIT_MISMATCH, "{}: {}: {}", what, how, out);
        assert!(out.starts_with("MISMATCH"), "{}: {}: {}", what, how, out);
    }
}

// Fault: a missing file gave the text "file missing", which was compared with the stored text, so a
// result.json that held "file missing" as a digest made a folder with no list files pass.
#[test]
fn a_missing_file_is_never_equal_to_what_result_json_holds() {
    let dir = fresh_run("sentinel-missing");
    let mut r = read_result(&dir);
    let mut d = child(&r, "digests");
    for name in ["trace", "observations", "events", "annotations"] {
        fs::remove_file(dir.join(format!("{}.jsonl", name))).unwrap();
        set(&mut d, name, Value::str("file missing"));
    }
    set(&mut r, "digests", Value::Obj(d));
    set(&mut r, "artifacts", Value::obj(vec![("gone.bin", Value::str("file missing")), ("../x", Value::str("not a plain file name"))]));
    set(&mut r, "ticks", Value::int(99));
    write_result(&dir, r);
    all_say_mismatch(&dir, "list files deleted, digests set to the words of the old sentinel");
    let (_, out) = verify(&[&s(&dir), "--files-only"]);
    assert!(out.contains("trace.jsonl (file)") && out.contains("file missing") && out.contains("not one of the six files of a run"), "{}", out);
    assert!(!out.contains("files intact"), "{}", out);

    // One file gone, its two records changed to each of the words this program prints for it.
    for words in ["file missing", "not a plain file name", "not a regular file (a link, a folder or a device is not read)", "(absent)", ""] {
        let dir = fresh_run("sentinel-one");
        fs::remove_file(dir.join("events.jsonl")).unwrap();
        let mut r = read_result(&dir);
        let mut d = child(&r, "digests");
        set(&mut d, "events", Value::str(words));
        let mut a = child(&r, "artifacts");
        set(&mut a, "events.jsonl", Value::str(words));
        set(&mut r, "digests", Value::Obj(d));
        set(&mut r, "artifacts", Value::Obj(a));
        write_result(&dir, r);
        all_say_mismatch(&dir, words);
    }
}

// Fault: "verified" was printed for a result.json with a digest removed or with `artifacts` replaced,
// because only the digests that were present were compared and `artifacts` was never compared.
#[test]
fn every_digest_and_every_artifact_must_be_recorded() {
    for name in ["trace", "observations", "events", "annotations", "finalState"] {
        for gone in [None, Some(Value::Null), Some(Value::int(1)), Some(Value::str("sha256:00"))] {
            let dir = fresh_run("digest-absent");
            let mut r = read_result(&dir);
            let mut d = child(&r, "digests");
            match &gone {
                None => d.retain(|(k, _)| k != name),
                Some(v) => set(&mut d, name, v.clone()),
            }
            set(&mut r, "digests", Value::Obj(d));
            write_result(&dir, r);
            all_say_mismatch(&dir, &format!("digest {} made {:?}", name, gone));
        }
    }
    // The reviewer's two folders.
    let dir = fresh_run("digest-and-artifact-removed");
    let mut r = read_result(&dir);
    let mut d = child(&r, "digests");
    d.retain(|(k, _)| k != "finalState");
    let mut a = child(&r, "artifacts");
    a.retain(|(k, _)| k != "trace.jsonl");
    set(&mut r, "digests", Value::Obj(d));
    set(&mut r, "artifacts", Value::Obj(a));
    write_result(&dir, r);
    all_say_mismatch(&dir, "finalState and the trace.jsonl artifact removed");

    let dir = fresh_run("artifacts-text-and-extra-digest");
    let mut r = read_result(&dir);
    let mut d = child(&r, "digests");
    d.push(("bogus".to_string(), Value::str("x")));
    set(&mut r, "digests", Value::Obj(d));
    set(&mut r, "artifacts", Value::str("x"));
    write_result(&dir, r);
    all_say_mismatch(&dir, "artifacts made text, a sixth digest added");
    let (_, out) = verify(&[&s(&dir)]);
    assert!(out.contains("result.json digest \"bogus\"") && out.contains("result.json field \"artifacts\""), "{}", out);

    for (what, value) in [("removed", None), ("null", Some(Value::Null)), ("a list", Some(Value::Arr(vec![]))), ("empty", Some(Value::Obj(vec![])))] {
        let dir = fresh_run("artifacts-gone");
        let mut r = read_result(&dir);
        match value {
            None => r.retain(|(k, _)| k != "artifacts"),
            Some(v) => set(&mut r, "artifacts", v),
        }
        write_result(&dir, r);
        all_say_mismatch(&dir, &format!("artifacts {}", what));
    }
    // A field of the summary that a rerun does not write, also one named like a list.
    for extra in ["trace", "manifest", "inputs", "note"] {
        let dir = fresh_run("summary-extra");
        let mut r = read_result(&dir);
        r.push((extra.to_string(), Value::Arr(vec![])));
        write_result(&dir, r);
        let (code, out) = verify(&[&s(&dir)]);
        assert_eq!(code, EXIT_MISMATCH, "{}: {}", extra, out);
    }
}

// Fault: any name under `artifacts` was opened if it held no slash, so "NUL" (a Windows device) was
// read and matched the digest of the empty text. Only the six files of a run are opened now.
#[test]
fn only_the_six_files_of_a_run_are_opened() {
    let empty = digest_text("");
    for name in ["NUL", "nul", "CON", "COM1", ".", "..", "", "meta.json", "result.json", "x/../trace.jsonl", "..\\x", "C:trace.jsonl", "TRACE.JSONL", "trace.jsonl "] {
        let dir = fresh_run("artifact-name");
        let mut r = read_result(&dir);
        let mut a = child(&r, "artifacts");
        a.push((name.to_string(), Value::str(empty.clone())));
        set(&mut r, "artifacts", Value::Obj(a));
        write_result(&dir, r);
        all_say_mismatch(&dir, &format!("artifact named {:?}", name));
        let (_, out) = verify(&[&s(&dir), "--files-only"]);
        assert!(out.contains("not one of the six files of a run"), "{:?}: {}", name, out);
    }
    // A folder where a file should be is not a file of a run.
    let dir = fresh_run("folder-for-file");
    fs::remove_file(dir.join("annotations.jsonl")).unwrap();
    fs::create_dir(dir.join("annotations.jsonl")).unwrap();
    all_say_mismatch(&dir, "annotations.jsonl is a folder");
    assert!(verify(&[&s(&dir)]).1.contains("not a regular file"));
    let dir = fresh_run("folder-for-result");
    fs::remove_file(dir.join("result.json")).unwrap();
    fs::create_dir(dir.join("result.json")).unwrap();
    assert_eq!(verify(&[&s(&dir)]).0, EXIT_REJECTED);
}

// A link is not followed. Unix only: making a link on Windows needs a privilege a test cannot assume.
#[cfg(unix)]
#[test]
fn a_link_in_a_run_folder_is_not_followed() {
    let dir = fresh_run("link");
    let elsewhere = scratch("link-target").with_extension("jsonl");
    fs::rename(dir.join("trace.jsonl"), &elsewhere).unwrap();
    std::os::unix::fs::symlink(&elsewhere, dir.join("trace.jsonl")).unwrap();
    all_say_mismatch(&dir, "trace.jsonl is a link to the same bytes elsewhere");
    let dir = fresh_run("link-result");
    let elsewhere = scratch("link-target-result").with_extension("json");
    fs::rename(dir.join("result.json"), &elsewhere).unwrap();
    std::os::unix::fs::symlink(&elsewhere, dir.join("result.json")).unwrap();
    assert_eq!(verify(&[&s(&dir)]).0, EXIT_REJECTED);
}

// Fault: every file was read whole whatever its size (a 300 MB trace was read; result.json was
// allowed 64 MiB and a 60 MB one took a gigabyte of memory). Sizes are asked first now.
#[test]
fn an_oversize_file_is_refused_by_its_size_before_it_is_read() {
    let dir = fresh_run("oversize-list");
    // 64 MiB + 1 byte, made by setting the length: nothing this large is written by a run.
    fs::OpenOptions::new().write(true).open(dir.join("trace.jsonl")).unwrap().set_len(2 * 33554432 + 1).unwrap();
    let started = std::time::Instant::now();
    let (code, out) = verify(&[&s(&dir), "--files-only"]);
    fs::remove_file(dir.join("trace.jsonl")).unwrap(); // give the space back at once
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.contains("larger than any file of a run"), "{}", out);
    assert!(started.elapsed() < std::time::Duration::from_secs(20), "took {:?}", started.elapsed());

    // result.json: 1 MiB at most. This one is 1.2 MB of keys, the shape that also took minutes to read.
    let dir = fresh_run("oversize-result");
    let mut r = read_result(&dir);
    for i in 0..120_000 {
        r.push((format!("k{}", i), Value::int(0)));
    }
    fs::write(dir.join("result.json"), canonical_json(&Value::Obj(r)).unwrap()).unwrap();
    assert!(fs::metadata(dir.join("result.json")).unwrap().len() > 1048576);
    let started = std::time::Instant::now();
    for (code, out) in [verify(&[&s(&dir)]), verify(&[&s(&dir), "--files-only"]), rs(&["replay", &s(&dir), "--verify"])] {
        assert_eq!(code, EXIT_REJECTED, "{}", out);
        assert!(out.contains("E_MANIFEST_SIZE"), "{}", out);
    }
    // Just under the limit, with very many keys: answered (a mismatch) without the old slow scan.
    let mut r = read_result(&dir.parent().unwrap().join("oversize-list"));
    for i in 0..70_000 {
        r.push((format!("k{}", i), Value::int(0)));
    }
    fs::write(dir.join("result.json"), canonical_json(&Value::Obj(r)).unwrap()).unwrap();
    assert!(fs::metadata(dir.join("result.json")).unwrap().len() < 1048576);
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.lines().count() < 400, "the report is bounded: {} lines", out.lines().count());
    assert!(started.elapsed() < std::time::Duration::from_secs(60), "took {:?}", started.elapsed());
}

// Fault found by comparing with the JavaScript replay: it does not look at `artifacts`, so a folder
// whose manifest.json or inputs.json was rewritten (same content, other bytes) is "verified" there.
// The decision (crates/RUST.md): both Rust programs are the stricter side. A folder is verified
// only when its six files are byte for byte the ones a run writes. These are the ten cases.
#[test]
fn a_rewritten_file_or_a_wrong_artifact_record_is_a_mismatch_in_both_programs() {
    fn pretty(text: &str) -> String {
        pretty_json(&parse_json_strict(text).unwrap()).unwrap() + "\n"
    }
    fn reversed(text: &str) -> String {
        let mut pairs = parse_json_strict(text).unwrap().as_object().unwrap().clone();
        pairs.reverse();
        let body: Vec<String> = pairs.iter().map(|(k, v)| format!("{}:{}", canonical_json(&Value::str(k.clone())).unwrap(), canonical_json(v).unwrap())).collect();
        format!("{{{}}}\n", body.join(","))
    }
    type Edit = Box<dyn Fn(&Path)>;
    fn rewrite(file: &'static str, f: fn(&str) -> String) -> Edit {
        Box::new(move |dir: &Path| fs::write(dir.join(file), f(&fs::read_to_string(dir.join(file)).unwrap())).unwrap())
    }
    fn record(file: &'static str, digest: String) -> Edit {
        Box::new(move |dir: &Path| {
            let mut r = read_result(dir);
            let mut a = child(&r, "artifacts");
            set(&mut a, file, Value::str(digest.clone()));
            set(&mut r, "artifacts", Value::Obj(a));
            write_result(dir, r);
        })
    }
    let wrong = digest_text("something else");
    let cases: Vec<(&str, Edit)> = vec![
        ("manifest.json indented", rewrite("manifest.json", pretty)),
        ("manifest.json keys reversed", rewrite("manifest.json", reversed)),
        ("manifest.json with a byte-order mark", rewrite("manifest.json", |t| format!("\u{feff}{}", t))),
        ("manifest.json without its last line feed", rewrite("manifest.json", |t| t.trim_end().to_string())),
        ("inputs.json indented", rewrite("inputs.json", pretty)),
        ("inputs.json numbers written 1.0 and 1e0", rewrite("inputs.json", |t| t.replacen("\"a\":1,", "\"a\":1.0,", 1).replacen("\"tick\":0", "\"tick\":0e0", 1))),
        ("inputs.json with a byte-order mark", rewrite("inputs.json", |t| format!("\u{feff}{}", t))),
        ("wrong artifact digest for manifest.json", record("manifest.json", wrong.clone())),
        ("wrong artifact digest for trace.jsonl", record("trace.jsonl", wrong.clone())),
        ("an artifact entry for a file that is absent", record("absent.jsonl", wrong.clone())),
    ];
    assert_eq!(cases.len(), 10);
    for (what, edit) in &cases {
        let dir = fresh_run("rewritten");
        let before: Vec<Vec<u8>> = ["manifest.json", "inputs.json", "result.json"].iter().map(|f| fs::read(dir.join(f)).unwrap()).collect();
        edit(&dir);
        let after: Vec<Vec<u8>> = ["manifest.json", "inputs.json", "result.json"].iter().map(|f| fs::read(dir.join(f)).unwrap()).collect();
        assert_ne!(before, after, "{}: the edit changed nothing", what);
        all_say_mismatch(&dir, what);
    }
    // A rewritten file whose artifact record was rewritten to match: the files-only check cannot
    // tell (it says so); the full check can, because a rerun writes other bytes.
    let dir = fresh_run("rewritten-and-recorded");
    let text = pretty(&fs::read_to_string(dir.join("manifest.json")).unwrap());
    fs::write(dir.join("manifest.json"), &text).unwrap();
    record("manifest.json", digest_text(&text))(&dir);
    assert_eq!(verify(&[&s(&dir), "--files-only"]).0, EXIT_OK);
    let (code, out) = verify(&[&s(&dir)]);
    assert_eq!(code, EXIT_MISMATCH, "{}", out);
    assert!(out.contains("manifest.json (artifact, against the rerun)"), "{}", out);
}

// Faults: three small differences of exit code or error code from the JavaScript command line.
#[test]
fn exit_codes_follow_the_javascript_command_line() {
    // `digests` as text or as a list: a mismatch (1), as in JavaScript; absent or null: rejected (2).
    for (value, want) in [(Some(Value::str("x")), EXIT_MISMATCH), (Some(Value::Arr(vec![Value::int(1)])), EXIT_MISMATCH), (Some(Value::Bool(true)), EXIT_MISMATCH), (Some(Value::Null), EXIT_REJECTED), (Some(Value::str("")), EXIT_REJECTED), (None, EXIT_REJECTED)] {
        let dir = fresh_run("digests-shape");
        let mut r = read_result(&dir);
        match &value {
            None => r.retain(|(k, _)| k != "digests"),
            Some(v) => set(&mut r, "digests", v.clone()),
        }
        write_result(&dir, r);
        for (code, out) in [verify(&[&s(&dir)]), rs(&["replay", &s(&dir), "--verify"]), verify(&[&s(&dir), "--files-only"])] {
            assert_eq!(code, want, "digests = {:?}: {}", value, out);
        }
    }
    // help is not wrong usage.
    for word in ["help", "--help", "-h"] {
        let (code, out) = rs(&[word]);
        assert_eq!(code, EXIT_OK, "{}", out);
        assert!(out.starts_with("usage:"), "{}", out);
        assert_eq!(verify(&[word]).0, EXIT_OK);
    }
    // `<name>.inputs.json` that is a folder: the inputs file is not found (E_MANIFEST); it is not
    // skipped, which ended in E_DIGEST_MISMATCH.
    let dir = scratch("inputs-is-a-folder");
    fs::create_dir_all(dir.join("m.inputs.json")).unwrap();
    fs::copy(manifests().join("fano-f-then-g.json"), dir.join("m.json")).unwrap();
    let (code, out) = rs(&["validate", &s(&dir.join("m.json"))]);
    assert_eq!(code, EXIT_REJECTED, "{}", out);
    assert!(out.contains("E_MANIFEST") && out.contains("inputs file not found") && !out.contains("E_DIGEST_MISMATCH"), "{}", out);
}

// Fault: --files-only printed "status complete" as if it had been checked.
#[test]
fn files_only_says_what_it_did_not_check() {
    let dir = fresh_run("files-only-words");
    let mut r = read_result(&dir);
    set(&mut r, "status", Value::str("invalid"));
    set(&mut r, "ticks", Value::int(7));
    write_result(&dir, r);
    let (code, out) = verify(&[&s(&dir), "--files-only"]);
    assert_eq!(code, EXIT_OK, "{}", out);
    assert!(out.contains("invalid (as stored in result.json, not checked)"), "{}", out);
    assert!(out.contains("NOT checked: status, ticks, metrics, validity"), "{}", out);
    assert_eq!(out.matches("NOT checked").count(), 2, "{}", out);
    assert_eq!(verify(&[&s(&dir)]).0, EXIT_MISMATCH);
}
