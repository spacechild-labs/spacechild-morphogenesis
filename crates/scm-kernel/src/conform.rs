//! Conformance: this kernel against the Python oracle's fixture files and against the digests the
//! JavaScript command line wrote. One copy of every check, used by `cargo test` and by
//! `scm-rs conform`. A check that could not be made (a missing file) is an error, never a pass.

use crate::e0::{self, Op};
use crate::law::{Law, Quality};
use crate::registry::run_manifest;
use scm_model::digest::{digest_bytes, digest_text};
use scm_model::json::{canonical_json, parse_json_strict, Value};
use scm_model::topology::{fano_topology, pair_projection, topology_digest, topology_stats, FANO_LINES};
use std::fs;
use std::path::Path;

/// One named check and what it found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Check {
    pub name: &'static str,
    pub pass: bool,
    pub detail: String,
}

fn check(name: &'static str, problems: Vec<String>, counted: String) -> Check {
    if problems.is_empty() {
        Check { name, pass: true, detail: counted }
    } else {
        let shown: Vec<String> = problems.iter().take(5).cloned().collect();
        Check { name, pass: false, detail: format!("{} problem(s): {}", problems.len(), shown.join("; ")) }
    }
}

pub const FIXTURE_FILES: [&str; 6] = ["e0-topology.json", "e0-onestep.json", "e0-compose.json", "e0-golden.json", "e0-invalid.json", "e0-automorphisms.json"];

/// Read one fixture file. A missing file is the oracle not having been run, and says so.
pub fn read_fixture_bytes(dir: &Path, name: &str) -> Result<Vec<u8>, String> {
    fs::read(dir.join(name)).map_err(|_| format!("oracle fixture missing: run python tools/oracle/oracle.py ({} not found in {})", name, dir.display()))
}

pub fn read_fixture(dir: &Path, name: &str) -> Result<Value, String> {
    let bytes = read_fixture_bytes(dir, name)?;
    let text = String::from_utf8(bytes).map_err(|_| format!("{} is not UTF-8", name))?;
    parse_json_strict(&text).map_err(|e| format!("{}: {}", name, e))
}

fn ints(v: Option<&Value>) -> Vec<i64> {
    v.and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_whole).collect()).unwrap_or_default()
}

fn rows(v: Option<&Value>) -> Vec<Vec<i64>> {
    v.and_then(Value::as_array).map(|a| a.iter().map(|r| ints(Some(r))).collect()).unwrap_or_default()
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}

fn whole(v: &Value, key: &str) -> i64 {
    v.get(key).and_then(Value::as_whole).unwrap_or(-1)
}

fn apply(s: u8, op: &Op) -> u8 {
    e0::apply_op(s as i64, op.index as i64).expect("a reference operation on a state")
}

/// The files are the ones MANIFEST.json names, and each is exactly canonical JSON plus a line feed
/// as this crate writes it (so the reader, the number text and the writer agree with Python's).
pub fn check_fixture_files(dir: &Path) -> Result<Check, String> {
    let manifest = read_fixture(dir, "MANIFEST.json")?;
    let listed = manifest.get("files").and_then(Value::as_object).cloned().unwrap_or_default();
    let mut problems = Vec::new();
    if listed.len() != FIXTURE_FILES.len() {
        problems.push(format!("MANIFEST.json lists {} files, expected {}", listed.len(), FIXTURE_FILES.len()));
    }
    for name in FIXTURE_FILES {
        let bytes = read_fixture_bytes(dir, name)?;
        let want = listed.iter().find(|(k, _)| k == name).and_then(|(_, v)| v.as_str()).unwrap_or("(not listed)");
        if digest_bytes(&bytes) != want {
            problems.push(format!("{}: digest of the bytes is not the listed one", name));
        }
        let value = read_fixture(dir, name)?;
        let again = canonical_json(&value).map_err(|e| e.to_string())? + "\n";
        if again.as_bytes() != bytes.as_slice() {
            problems.push(format!("{}: canonical text written here differs from the file", name));
        }
    }
    let own = read_fixture_bytes(dir, "MANIFEST.json")?;
    if (canonical_json(&manifest).map_err(|e| e.to_string())? + "\n").as_bytes() != own.as_slice() {
        problems.push("MANIFEST.json: canonical text written here differs from the file".into());
    }
    Ok(check("fixture-files", problems, "6 files match their listed digests; 7 files rewrite byte for byte".into()))
}

/// Lines, degrees, pair counts, the 21 operations and the topology digest.
pub fn check_topology(dir: &Path) -> Result<Check, String> {
    let f = read_fixture(dir, "e0-topology.json")?;
    let mut problems = Vec::new();
    let fano = fano_topology();
    let lines: Vec<Vec<i64>> = FANO_LINES.iter().map(|l| l.iter().map(|p| *p as i64).collect()).collect();
    if rows(f.get("lines")) != lines {
        problems.push("lines differ".into());
    }
    if ints(f.get("points")) != (1..=7).collect::<Vec<i64>>() {
        problems.push("points differ".into());
    }
    if text(&f, "topologyDigest") != topology_digest(&fano) {
        problems.push(format!("topology digest here is {}", topology_digest(&fano)));
    }
    let stats = topology_stats(&fano);
    if ints(f.get("pointDegree")) != stats.degree.iter().map(|d| *d as i64).collect::<Vec<i64>>() {
        problems.push("point degrees differ".into());
    }
    let m = pair_projection(&fano);
    let mut pairs = Vec::new();
    for i in 1..=7usize {
        for j in (i + 1)..=7 {
            pairs.push(vec![i as i64, j as i64, m[i - 1][j - 1] as i64]);
        }
    }
    if rows(f.get("pairLineCount")) != pairs {
        problems.push("pair line counts differ".into());
    }
    if !stats.is_seven_point_plane {
        problems.push("the reference is not reported as the seven-point plane".into());
    }
    let listed = f.get("ops").and_then(Value::as_array).cloned().unwrap_or_default();
    let table = e0::ops();
    if listed.len() != 21 || table.len() != 21 {
        problems.push(format!("{} operations listed, {} here", listed.len(), table.len()));
    }
    for (o, op) in listed.iter().zip(table.iter()) {
        let same = whole(o, "index") == op.index as i64
            && text(o, "id") == op.id
            && whole(o, "line") == op.line as i64
            && whole(o, "a") == op.a as i64
            && whole(o, "b") == op.b as i64
            && whole(o, "target") == op.target as i64;
        if !same {
            problems.push(format!("operation {} differs", op.index));
        }
        if e0::op_index_of(op.a as i64, op.b as i64, op.target as i64).ok() != Some(op.index) || e0::op_index_of(op.b as i64, op.a as i64, op.target as i64).ok() != Some(op.index) {
            problems.push(format!("operation {} is not found by its sites", op.index));
        }
    }
    Ok(check("topology", problems, "7 lines, degrees, 21 pair counts, 21 operations and the topology digest equal".into()))
}

/// All 128 x 21 one-step results, through every door, and the 128 state digests.
pub fn check_onestep(dir: &Path) -> Result<Check, String> {
    let f = read_fixture(dir, "e0-onestep.json")?;
    let next = rows(f.get("next"));
    let digests = f.get("stateDigests").and_then(Value::as_array).cloned().unwrap_or_default();
    let mut problems = Vec::new();
    if whole(&f, "states") != 128 || whole(&f, "ops") != 21 || next.len() != 128 || digests.len() != 128 {
        return Ok(check("onestep", vec!["the fixture does not hold 128 states x 21 operations".into()], String::new()));
    }
    let law = e0::E0Law;
    let mut compared = 0;
    for s in 0..128i64 {
        if next[s as usize].len() != 21 {
            problems.push(format!("state {} has {} entries", s, next[s as usize].len()));
            continue;
        }
        for op in e0::ops() {
            let want = next[s as usize][op.index];
            let (a, b, c) = (op.a as i64, op.b as i64, op.target as i64);
            let got = [
                e0::apply_op(s, op.index as i64),
                e0::fold(s, a, b, c),
                e0::fold(s, b, a, c),
                e0::fold_line(s, op.line as i64, c),
                e0::fold_value(&Value::int(s), Some(&Value::int(a)), Some(&Value::int(b)), Some(&Value::int(c))),
                e0::fold_line_value(&Value::int(s), Some(&Value::int(op.line as i64)), Some(&Value::int(c))),
                e0::apply_op_value(&Value::int(s), Some(&Value::int(op.index as i64))),
            ];
            compared += 1;
            if got.iter().any(|g| g.as_ref().map(|v| *v as i64).ok() != Some(want)) {
                problems.push(format!("state {} op {}: expected {}", s, op.index, want));
            }
        }
        let d = law.state_digest(&(s as u8)).map_err(|e| e.to_string())?;
        if digests[s as usize].as_str() != Some(&d) {
            problems.push(format!("state digest of {} differs", s));
        }
        let bits = e0::state_to_bits(s as u8);
        if e0::bits_to_state(&bits).ok() != Some(s as u8) || e0::state_from_ones(&e0::ones_of(s as u8).iter().map(|p| *p as i64).collect::<Vec<_>>()).ok() != Some(s as u8) {
            problems.push(format!("state {} does not survive its text or its list of sites", s));
        }
    }
    Ok(check("onestep", problems, format!("{} one-step results equal through 7 doors; 128 state digests equal", compared)))
}

/// Every operation is its own inverse on all 128 states; 672 single applications change the state.
pub fn check_self_inverse(dir: &Path) -> Result<Check, String> {
    let f = read_fixture(dir, "e0-compose.json")?;
    let mut problems = Vec::new();
    let (mut restored, mut changed) = (0, 0);
    for s in 0..=127u8 {
        for op in e0::ops() {
            let once = apply(s, op);
            if once != s {
                changed += 1;
            }
            if apply(once, op) == s {
                restored += 1;
            } else {
                problems.push(format!("state {} op {} is not restored", s, op.index));
            }
        }
    }
    if f.get("allSelfInverse") != Some(&Value::Bool(true)) || whole(&f, "selfInverseChecked") != 2688 {
        problems.push("the fixture does not state 2688 self-inverse checks".into());
    }
    if restored != 2688 || changed != 672 {
        problems.push(format!("{} restored, {} changed", restored, changed));
    }
    Ok(check("self-inverse", problems, format!("{} of 2688 double applications restore the state; {} single applications change it", restored, changed)))
}

/// The 441 x 128 composition table, the 21 x 21 commute table, and the count of non-commuting pairs.
pub fn check_compose(dir: &Path) -> Result<Check, String> {
    let f = read_fixture(dir, "e0-compose.json")?;
    let then = rows(f.get("then"));
    let commutes = rows(f.get("commutes"));
    let mut problems = Vec::new();
    if then.len() != 441 || commutes.len() != 21 {
        return Ok(check("compose", vec![format!("{} composition rows and {} commute rows", then.len(), commutes.len())], String::new()));
    }
    let table = e0::ops();
    let mut non_commuting = 0;
    for p in 0..21 {
        for q in 0..21 {
            let row = &then[p * 21 + q];
            let mut same_both_ways = true;
            for s in 0..=127u8 {
                let pq = apply(apply(s, &table[p]), &table[q]);
                let qp = apply(apply(s, &table[q]), &table[p]);
                if row.get(s as usize).copied() != Some(pq as i64) {
                    problems.push(format!("then[{}*21+{}][{}] expected {:?}, here {}", p, q, s, row.get(s as usize), pq));
                }
                if pq != qp {
                    same_both_ways = false;
                }
            }
            if commutes[p].get(q).copied() != Some(same_both_ways as i64) {
                problems.push(format!("commutes[{}][{}] differs", p, q));
            }
            if p < q && !same_both_ways {
                non_commuting += 1;
            }
        }
    }
    if whole(&f, "nonCommutingUnorderedPairs") != non_commuting {
        problems.push(format!("non-commuting unordered pairs: {} here", non_commuting));
    }
    Ok(check("compose", problems, format!("56448 compositions equal; 441 commute entries equal; {} of 210 unordered pairs do not commute", non_commuting)))
}

/// The golden order case: F = T(1,2;3), G = T(3,4;7), start 1101000.
pub fn check_golden(dir: &Path) -> Result<Check, String> {
    let f = read_fixture(dir, "e0-golden.json")?;
    let mut problems = Vec::new();
    let initial = f.get("initial").cloned().unwrap_or(Value::Null);
    let start = e0::state_from_ones(&ints(initial.get("ones"))).map_err(|e| e.to_string())?;
    if start as i64 != whole(&initial, "state") || e0::state_to_bits(start) != text(&initial, "bits") || e0::bits_to_state(text(&initial, "bits")).ok() != Some(start) {
        problems.push("the initial state differs".into());
    }
    for name in ["F", "G"] {
        let g = f.get(name).cloned().unwrap_or(Value::Null);
        let index = whole(&g, "index");
        if !(0..21).contains(&index) || e0::ops()[index as usize].id != text(&g, "id") {
            problems.push(format!("{} is not the named operation", name));
        }
    }
    let cases = f.get("cases").and_then(Value::as_array).cloned().unwrap_or_default();
    if cases.len() != 4 {
        problems.push(format!("{} cases", cases.len()));
    }
    for c in &cases {
        let mut states = vec![start as i64];
        let mut s = start as i64;
        for k in ints(c.get("ops")) {
            s = e0::apply_op(s, k).map_err(|e| e.to_string())? as i64;
            states.push(s);
        }
        if states != ints(c.get("states")) {
            problems.push(format!("{}: states {:?}", text(c, "name"), states));
        }
        if e0::ones_of(s as u8).iter().map(|p| *p as i64).collect::<Vec<_>>() != ints(c.get("finalOnes")) {
            problems.push(format!("{}: final sites differ", text(c, "name")));
        }
    }
    let g_twice = (0..128).all(|s| e0::apply_op(e0::apply_op(s, 17).unwrap() as i64, 17).ok() == Some(s as u8));
    if f.get("gTwiceRestoresAll128") != Some(&Value::Bool(g_twice)) || !g_twice {
        problems.push("G twice does not restore all 128 states".into());
    }
    Ok(check("golden", problems, format!("{} order cases equal (F then G ends 79, G then F ends 15)", cases.len())))
}

/// Every refused call of the oracle's list is refused here with the same code.
pub fn check_invalid(dir: &Path) -> Result<Check, String> {
    let f = read_fixture(dir, "e0-invalid.json")?;
    let cases = f.get("cases").and_then(Value::as_array).cloned().unwrap_or_default();
    let mut problems = Vec::new();
    if cases.len() < 40 {
        problems.push(format!("only {} cases", cases.len()));
    }
    for c in &cases {
        let state = c.get("state").cloned().unwrap_or(Value::Null);
        let args = c.get("args").cloned().unwrap_or(Value::Null);
        let got = match text(c, "form") {
            "fold" => e0::fold_value(&state, args.get("a"), args.get("b"), args.get("c")),
            "line" => e0::fold_line_value(&state, args.get("line"), args.get("target")),
            "index" => e0::apply_op_value(&state, args.get("op")),
            other => {
                problems.push(format!("{}: unknown form {}", text(c, "name"), other));
                continue;
            }
        };
        match got {
            Ok(s) => problems.push(format!("{}: accepted, gave {}", text(c, "name"), s)),
            Err(e) if e.code != text(c, "code") => problems.push(format!("{}: {} here, {} expected", text(c, "name"), e.code, text(c, "code"))),
            Err(_) => {}
        }
    }
    Ok(check("invalid", problems, format!("{} refused calls give the same code", cases.len())))
}

/// The 168 relabelings, in order, and what they do to the fold.
pub fn check_automorphisms(dir: &Path) -> Result<Check, String> {
    let f = read_fixture(dir, "e0-automorphisms.json")?;
    let listed = rows(f.get("perms"));
    let here: Vec<Vec<i64>> = e0::automorphisms().iter().map(|p| p[1..].iter().map(|v| *v as i64).collect()).collect();
    let mut problems = Vec::new();
    if whole(&f, "count") != 168 || here.len() != 168 {
        problems.push(format!("{} relabelings here, {} stated", here.len(), whole(&f, "count")));
    }
    if listed != here {
        problems.push("the lists of relabelings differ".into());
    }
    let table = e0::ops();
    let mut equal = 0u32;
    for p in e0::automorphisms() {
        let full: Vec<i64> = p.iter().map(|v| *v as i64).collect();
        if !e0::is_automorphism(&full) {
            problems.push("a listed relabeling is not reported as one".into());
        }
        for s in 0..=127u8 {
            for op in table {
                match e0::relabel_op(p, op.index) {
                    Ok(k) if apply(e0::relabel_state(p, s), &table[k]) == e0::relabel_state(p, apply(s, op)) => equal += 1,
                    _ => {}
                }
            }
        }
    }
    if equal != 451_584 {
        problems.push(format!("{} of 451584 comparisons equal", equal));
    }
    // Every permutation that is NOT a relabeling breaks the rule somewhere, or maps a line off the lines.
    let (mut others, mut broken) = (0, 0);
    let mut p = [0u8, 1, 2, 3, 4, 5, 6, 7];
    loop {
        let full: Vec<i64> = p.iter().map(|v| *v as i64).collect();
        if !e0::is_automorphism(&full) {
            others += 1;
            let breaks = table.iter().any(|op| match e0::relabel_op(&p, op.index) {
                Err(e) => e.code == "E_OP_NOT_A_LINE",
                Ok(k) => (0..=127u8).any(|s| apply(e0::relabel_state(&p, s), &table[k]) != e0::relabel_state(&p, apply(s, op))),
            });
            if breaks {
                broken += 1;
            }
        }
        // next permutation of p[1..8] in lexicographic order
        let tail = &mut p[1..];
        let mut i = tail.len() - 1;
        while i > 0 && tail[i - 1] >= tail[i] {
            i -= 1;
        }
        if i == 0 {
            break;
        }
        let mut j = tail.len() - 1;
        while tail[j] <= tail[i - 1] {
            j -= 1;
        }
        tail.swap(i - 1, j);
        tail[i..].reverse();
    }
    if others != 5040 - 168 || broken != others {
        problems.push(format!("{} other permutations, {} of them break the rule", others, broken));
    }
    Ok(check("automorphisms", problems, format!("168 relabelings equal and in order; {} comparisons equal; all {} other permutations break the rule", equal, others)))
}

/// What can be read back from states alone (docs/FOLD.md): of the 672 state-changing single
/// applications, 378 are explained by exactly one operation, 252 by two and 42 by three; an
/// unchanged state is never called identified.
pub fn check_identification() -> Check {
    let mut by_count = [0u32; 4];
    let mut problems = Vec::new();
    for s in 0..=127u8 {
        for op in e0::ops() {
            let next = apply(s, op);
            let found = e0::identify_ops(s, next);
            if !found.candidates.contains(&op.index) {
                problems.push(format!("state {} op {}: the applied operation is not among the candidates", s, op.index));
            }
            if next == s {
                if found.quality != Quality::Ambiguous || !found.idle_consistent {
                    problems.push(format!("state {} op {}: an unchanged state was not called ambiguous", s, op.index));
                }
            } else {
                by_count[found.candidates.len().min(3)] += 1;
                if (found.candidates.len() == 1) != (found.quality == Quality::Valid) {
                    problems.push(format!("state {} op {}: quality does not follow the candidate count", s, op.index));
                }
            }
        }
    }
    if by_count != [0, 378, 252, 42] {
        problems.push(format!("explained by one, two, three operations: {}, {}, {}", by_count[1], by_count[2], by_count[3]));
    }
    if e0::identify_ops(0, 127).quality != Quality::Invalid {
        problems.push("a step no single operation explains was not called invalid".into());
    }
    check("identification", problems, "672 changing applications: 378 identified, 252 with two candidates, 42 with three".into())
}

/// The checks against the oracle's files, in a fixed order.
pub fn check_oracle_fixtures(dir: &Path) -> Result<Vec<Check>, String> {
    Ok(vec![
        check_fixture_files(dir)?,
        check_topology(dir)?,
        check_onestep(dir)?,
        check_self_inverse(dir)?,
        check_compose(dir)?,
        check_golden(dir)?,
        check_invalid(dir)?,
        check_automorphisms(dir)?,
        check_identification(),
    ])
}

/// The inputs that belong to a manifest file: `<name>.inputs.json` beside it, or none.
pub fn inputs_beside(manifest_path: &Path) -> Result<Option<Value>, String> {
    let name = manifest_path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let guess = manifest_path.with_file_name(name.replace(".json", ".inputs.json"));
    if !name.ends_with(".json") || !guess.is_file() {
        return Ok(None);
    }
    let text = fs::read_to_string(&guess).map_err(|e| format!("{}: {}", guess.display(), e))?;
    parse_json_strict(&text).map(Some).map_err(|e| format!("{}: {}", guess.display(), e))
}

/// Every exact-law manifest in `manifest_dir`, run here, against what the JavaScript command line
/// wrote (`golden`, made by crates/tools/collect-run-digests.mjs): status, run id, tick count,
/// model digest, the five run digests, metrics, validity, and the digest of every file of the run
/// folder including result.json. One check per manifest, plus one that the two lists of names agree.
pub fn check_runs(manifest_dir: &Path, golden: &Path) -> Result<Vec<Check>, String> {
    let golden_text = fs::read_to_string(golden).map_err(|_| format!("run digests missing: run node crates/tools/collect-run-digests.mjs ({} not found)", golden.display()))?;
    let golden = parse_json_strict(&golden_text).map_err(|e| e.to_string())?;
    let expected = golden.get("runs").and_then(Value::as_object).cloned().unwrap_or_default();
    let mut names: Vec<String> = Vec::new();
    let mut entries: Vec<_> = fs::read_dir(manifest_dir).map_err(|e| format!("{}: {}", manifest_dir.display(), e))?.filter_map(|e| e.ok()).map(|e| e.path()).collect();
    entries.sort();
    let mut checks = Vec::new();
    for path in entries {
        let file = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        if !file.ends_with(".json") || file.ends_with(".inputs.json") {
            continue;
        }
        let source = fs::read_to_string(&path).map_err(|e| format!("{}: {}", path.display(), e))?;
        let manifest = parse_json_strict(&source).map_err(|e| format!("{}: {}", file, e))?;
        if manifest.get("lawId").and_then(Value::as_str) != Some(e0::LAW_ID) {
            continue;
        }
        let name = file.trim_end_matches(".json").to_string();
        names.push(name.clone());
        let mut problems = Vec::new();
        let want = match expected.iter().find(|(k, _)| *k == name) {
            Some((_, v)) => v.clone(),
            None => {
                checks.push(Check { name: "run", pass: false, detail: format!("{}: no digests recorded for this manifest", name) });
                continue;
            }
        };
        let inputs = inputs_beside(&path)?;
        let result = match run_manifest(&manifest, inputs.as_ref()) {
            Ok(r) => r,
            Err(e) => {
                checks.push(Check { name: "run", pass: false, detail: format!("{}: refused here: {}", name, e) });
                continue;
            }
        };
        let canon = |v: Option<&Value>| v.map(|v| canonical_json(v).unwrap_or_default()).unwrap_or_default();
        if result.status != text(&want, "status") {
            problems.push(format!("status {}", result.status));
        }
        if result.reason != text(&want, "reason") {
            problems.push(format!("reason {:?}", result.reason));
        }
        if result.run_id != text(&want, "runId") || result.model_digest != text(&want, "modelDigest") {
            problems.push("run id or model digest differs".into());
        }
        if result.ticks as i64 != whole(&want, "ticks") {
            problems.push(format!("ticks {}", result.ticks));
        }
        if canon(Some(&result.digests.to_value())) != canon(want.get("digests")) {
            problems.push(format!("the five digests differ: {}", canon(Some(&result.digests.to_value()))));
        }
        if canon(Some(&result.metrics)) != canon(want.get("metrics")) || canon(Some(&result.validity)) != canon(want.get("validity")) {
            problems.push("metrics or validity differ".into());
        }
        let files = result.files().map_err(|e| e.to_string())?;
        let artifacts = Value::Obj(files.iter().filter(|(n, _)| n != "result.json").map(|(n, t)| (n.clone(), Value::str(digest_text(t)))).collect());
        if canon(Some(&artifacts)) != canon(want.get("artifacts")) {
            problems.push("the digests of the run files differ".into());
        }
        let result_file = files.iter().find(|(n, _)| n == "result.json").map(|(_, t)| digest_text(t)).unwrap_or_default();
        if result_file != text(&want, "resultFile") {
            problems.push("result.json differs from the one the JavaScript command line wrote".into());
        }
        let detail = if problems.is_empty() {
            format!("{}: {} ticks, {}; five digests, metrics, validity and all 7 files equal", name, result.ticks, result.status)
        } else {
            format!("{}: {}", name, problems.join("; "))
        };
        checks.push(Check { name: "run", pass: problems.is_empty(), detail });
    }
    let mut recorded: Vec<String> = expected.iter().map(|(k, _)| k.clone()).collect();
    recorded.sort();
    names.sort();
    checks.push(Check {
        name: "run-list",
        pass: recorded == names && !names.is_empty(),
        detail: format!("{} exact-law manifests found, {} recorded", names.len(), recorded.len()),
    });
    Ok(checks)
}

// ---------------------------------------------------------------- against the JavaScript kernel's answers

fn read_json_file(path: &Path, how_to_make: &str) -> Result<Value, String> {
    let text = fs::read_to_string(path).map_err(|_| format!("reference file missing: run {} ({} not found)", how_to_make, path.display()))?;
    parse_json_strict(&text).map_err(|e| format!("{}: {}", path.display(), e))
}

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key).and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

/// Number text: every double in the vector file is written here exactly as JavaScript writes it
/// (shortest digits that read back, the same switch to exponent form), and the text reads back to
/// the same double.
pub fn check_float_vectors(path: &Path) -> Result<Check, String> {
    let f = read_json_file(path, "node crates/tools/gen-fixtures.mjs")?;
    let vectors = list(&f, "vectors");
    let mut problems = Vec::new();
    if vectors.len() < 1000 || vectors.len() as i64 != whole(&f, "count") {
        problems.push(format!("{} vectors", vectors.len()));
    }
    for v in vectors {
        let bits = match u64::from_str_radix(text(v, "bits"), 16) {
            Ok(b) if text(v, "bits").len() == 16 => b,
            _ => {
                problems.push(format!("unreadable bits {:?}", text(v, "bits")));
                continue;
            }
        };
        let x = f64::from_bits(bits);
        let want = text(v, "text");
        let here = scm_model::json::number_text(x);
        if here != want {
            problems.push(format!("{}: here {}, JavaScript {}", text(v, "bits"), here, want));
        }
        match parse_json_strict(want) {
            Ok(Value::Num(back)) if back.to_bits() == bits || (x == 0.0 && back == 0.0) => {}
            _ => problems.push(format!("{}: the text {} does not read back to the same double", text(v, "bits"), want)),
        }
    }
    Ok(check("number-text", problems, format!("{} doubles are written as JavaScript writes them and read back exactly", vectors.len())))
}

const JS_CONFORMANCE_SCHEMA: &str = "scm/fixture/js-conformance/0.2";
/// The parts of js-conformance.json and the fewest cases each must hold. The file also states its
/// own counts (`counts`), which must be met exactly; these floors stop a file that states zero.
const JS_CONFORMANCE_PARTS: [(&str, i64); 5] = [("parse", 50), ("topology", 50), ("shuffled", 60), ("resolve", 25), ("manifest", 230)];

/// The cases of js-conformance.json: reading text, canonical form, topology checks, shuffled
/// controls, topology choice, and manifest and inputs validation, each with the JavaScript
/// kernel's answer (an error code, or the digests of what was accepted).
pub fn check_js_conformance(path: &Path) -> Result<Vec<Check>, String> {
    use scm_model::topology::{resolve_topology, shuffled_triple_topology, validate_topology};
    let f = read_json_file(path, "node crates/tools/gen-fixtures.mjs")?;
    let code_of = |v: &Value| v.get("code").and_then(Value::as_str).map(str::to_string);
    let mut out = Vec::new();

    // The file itself: the right kind of file, and as many cases in each part as the generator
    // says it wrote. An empty or cut-down file would otherwise pass every check below on no cases.
    let mut problems = Vec::new();
    if text(&f, "schema") != JS_CONFORMANCE_SCHEMA {
        problems.push(format!("schema is {:?}, not {}", text(&f, "schema"), JS_CONFORMANCE_SCHEMA));
    }
    let counts = f.get("counts").cloned().unwrap_or(Value::Null);
    let mut total = 0;
    for (part, at_least) in JS_CONFORMANCE_PARTS {
        let have = list(&f, part).len() as i64;
        total += have;
        if have != whole(&counts, part) {
            problems.push(format!("part \"{}\" holds {} cases, the file says {}", part, have, whole(&counts, part)));
        }
        if have < at_least {
            problems.push(format!("part \"{}\" holds {} cases, fewer than the {} this check requires", part, have, at_least));
        }
    }
    out.push(check("js-reference-file", problems, format!("the answer file is whole: {} cases in {} parts, as many as it says", total, JS_CONFORMANCE_PARTS.len())));

    // Reading and canonical form.
    let mut problems = Vec::new();
    let cases = list(&f, "parse");
    for c in cases {
        let source = text(c, "source");
        let shown: String = source.chars().take(40).collect();
        let want_parse = c.get("parseCode").and_then(Value::as_str);
        match (parse_json_strict(source), want_parse) {
            (Err(e), Some(want)) if e.code == want => {}
            (Err(e), _) => problems.push(format!("{:?}: refused here with {}, JavaScript {:?}", shown, e.code, want_parse)),
            (Ok(_), Some(want)) => problems.push(format!("{:?}: read here, JavaScript refuses with {}", shown, want)),
            (Ok(v), None) => match (canonical_json(&v), c.get("canonCode").and_then(Value::as_str)) {
                (Err(e), Some(want)) if e.code == want => {}
                (Ok(t), None) if t == text(c, "canonical") && digest_text(&t) == text(c, "digest") => {}
                (got, want) => problems.push(format!("{:?}: canonical form here {:?}, JavaScript {:?} / {}", shown, got.map_err(|e| e.code), want, text(c, "canonical"))),
            },
        }
    }
    out.push(check("js-reading-and-canonical-form", problems, format!("{} texts: same refusals, same canonical bytes, same digests", cases.len())));

    // Topology validation.
    let mut problems = Vec::new();
    let cases = list(&f, "topology");
    for c in cases {
        let got = validate_topology(c.get("value").unwrap_or(&Value::Null));
        match (&got, code_of(c)) {
            (Err(e), Some(want)) if e.code == want => {}
            (Ok(t), None) if topology_digest(t) == text(c, "digest") => {}
            (got, want) => problems.push(format!("{}: here {:?}, JavaScript {:?}", text(c, "name"), got.as_ref().map(|_| "accepted").map_err(|e| e.code), want)),
        }
    }
    out.push(check("js-topology-validation", problems, format!("{} topology objects: same refusal codes, same digests", cases.len())));

    // Shuffled controls.
    let mut problems = Vec::new();
    let cases = list(&f, "shuffled");
    for c in cases {
        let seed = text(c, "seed");
        match shuffled_triple_topology(seed) {
            Ok(t) => {
                let edges: Vec<Vec<i64>> = t.edges.iter().map(|e| e.iter().map(|p| *p as i64).collect()).collect();
                let stats = topology_stats(&t);
                let coverage = Value::Obj(stats.pair_coverage.iter().map(|(k, v)| (k.to_string(), Value::int(*v as i64))).collect());
                if t.id != text(c, "id") || edges != rows(c.get("edges")) || topology_digest(&t) != text(c, "digest") {
                    problems.push(format!("seed {}: another control here", seed));
                }
                if canonical_json(&coverage).ok() != c.get("pairCoverage").and_then(|v| canonical_json(v).ok())
                    || stats.degree.iter().map(|d| *d as i64).collect::<Vec<_>>() != ints(c.get("degree"))
                    || Some(stats.every_pair_on_exactly_one_edge) != c.get("everyPairOnExactlyOneEdge").and_then(Value::as_bool)
                {
                    problems.push(format!("seed {}: statistics differ", seed));
                }
            }
            Err(e) => problems.push(format!("seed {}: refused here: {}", seed, e)),
        }
    }
    out.push(check("js-shuffled-controls", problems, format!("{} seeds give the same control, digest and statistics", cases.len())));

    // Topology choice from parameters.
    let mut problems = Vec::new();
    let cases = list(&f, "resolve");
    for c in cases {
        let params = c.get("parameters").cloned().unwrap_or(Value::Null);
        let shown = canonical_json(&params).unwrap_or_default();
        let opt = |v: Option<&Value>| v.and_then(Value::as_str).map(str::to_string);
        match (resolve_topology(&params), code_of(c)) {
            (Err(e), Some(want)) if e.code == want => {}
            (Ok(t), None) if t.digest == text(c, "digest") && t.pair_digest == opt(c.get("pairDigest")) && t.triple_digest == opt(c.get("tripleDigest")) => {}
            (got, want) => problems.push(format!("{}: here {:?}, JavaScript {:?}", shown, got.map(|t| t.digest).map_err(|e| e.code), want)),
        }
    }
    out.push(check("js-topology-choice", problems, format!("{} parameter sets: same refusals, same three digests", cases.len())));

    // Manifests and inputs.
    let mut problems = Vec::new();
    let cases = list(&f, "manifest");
    let mut refused = 0;
    let mut not_built = 0;
    for c in cases {
        let name = text(c, "name");
        let inputs_text = match (c.get("inputsText"), c.get("inputsRecipe")) {
            (Some(Value::Str(t)), _) => Some(t.clone()),
            (_, Some(r @ Value::Obj(_))) => {
                let count = whole(r, "count").max(0) as usize;
                Some(format!("{}{}{}", text(r, "head"), vec![text(r, "item"); count].join(","), text(r, "tail")))
            }
            _ => None,
        };
        let got = (|| {
            let manifest = parse_json_strict(text(c, "manifestText"))?;
            let inputs = match &inputs_text {
                Some(t) => Some(parse_json_strict(t)?),
                None => None,
            };
            crate::registry::validate_manifest(&manifest, inputs.as_ref())
        })();
        let want = code_of(c);
        if want.is_some() {
            refused += 1;
        }
        // A continuous law is not built here. Where JavaScript accepts such a manifest, the one
        // right answer of this core is E_NOT_IMPLEMENTED, after every general check has passed.
        let continuous = parse_json_strict(text(c, "manifestText"))
            .ok()
            .and_then(|m| m.get("lawId").and_then(Value::as_str).map(|id| id == crate::registry::LAW_E1 || id == crate::registry::LAW_E2))
            .unwrap_or(false);
        match (&got, &want) {
            (Err(e), Some(w)) if e.code == w => {}
            (Err(e), None) if continuous && e.code == scm_model::error::code::NOT_IMPLEMENTED => not_built += 1,
            (Ok(v), None) => {
                let a = c.get("accepted").cloned().unwrap_or(Value::Null);
                let m = v.manifest();
                let events = v.inputs().get("events").and_then(Value::as_array).map(Vec::len).unwrap_or(0) as i64;
                if scm_model::manifest::model_digest(m).ok().as_deref() != Some(text(&a, "modelDigest"))
                    || text(m, "inputDigest") != text(&a, "inputDigest")
                    || text(m, "topologyDigest") != text(&a, "topologyDigest")
                    || events != whole(&a, "events")
                {
                    problems.push(format!("{}: accepted on both sides but the digests differ", name));
                }
            }
            (got, want) => problems.push(format!("{}: here {:?}, JavaScript {:?}", name, got.as_ref().map(|_| "accepted").map_err(|e| e.code), want)),
        }
    }
    out.push(check("js-manifest-and-inputs", problems, format!(
            "{} manifests with inputs: {} refused with the same code, {} accepted with the same digests, {} of a continuous law accepted by JavaScript and stopped here as not built",
            cases.len(),
            refused,
            cases.len() - refused - not_built,
            not_built
        )));
    Ok(out)
}
