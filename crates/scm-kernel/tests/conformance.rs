//! This kernel against the Python oracle's fixture files (experiments/fixtures) and against the
//! answers of the JavaScript kernel (crates/fixtures). A missing file fails by name; nothing is
//! skipped quietly.

use scm_kernel::conform::{self, Check};
use std::path::PathBuf;

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..")
}
fn oracle() -> PathBuf {
    repo().join("experiments").join("fixtures")
}
fn reference(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("fixtures").join(name)
}

fn expect(result: Result<Check, String>) {
    let c = result.unwrap_or_else(|missing| panic!("{}", missing));
    assert!(c.pass, "{}: {}", c.name, c.detail);
    println!("{}: {}", c.name, c.detail);
}

fn expect_all(result: Result<Vec<Check>, String>, at_least: usize) {
    let checks = result.unwrap_or_else(|missing| panic!("{}", missing));
    assert!(checks.len() >= at_least, "only {} checks were made", checks.len());
    for c in &checks {
        println!("{}: {}", c.name, c.detail);
    }
    let failed: Vec<String> = checks.iter().filter(|c| !c.pass).map(|c| format!("{}: {}", c.name, c.detail)).collect();
    assert!(failed.is_empty(), "{}", failed.join("\n"));
}

#[test]
fn oracle_files_are_the_listed_ones_and_rewrite_byte_for_byte() {
    expect(conform::check_fixture_files(&oracle()));
}

#[test]
fn oracle_topology_lines_operations_and_digest() {
    expect(conform::check_topology(&oracle()));
}

#[test]
fn oracle_onestep_all_128_by_21_and_state_digests() {
    expect(conform::check_onestep(&oracle()));
}

#[test]
fn oracle_every_operation_is_its_own_inverse() {
    expect(conform::check_self_inverse(&oracle()));
}

#[test]
fn oracle_compositions_and_the_441_entry_commute_table() {
    expect(conform::check_compose(&oracle()));
}

#[test]
fn oracle_golden_f_and_g_case() {
    expect(conform::check_golden(&oracle()));
}

#[test]
fn oracle_invalid_cases_give_the_same_codes() {
    expect(conform::check_invalid(&oracle()));
}

#[test]
fn oracle_168_relabelings_and_their_action_on_the_fold() {
    expect(conform::check_automorphisms(&oracle()));
}

#[test]
fn identification_counts_of_the_specification() {
    let c = conform::check_identification();
    assert!(c.pass, "{}", c.detail);
}

#[test]
fn self_check_needs_no_fixture() {
    for (name, pass, detail) in scm_kernel::e0::self_check() {
        assert!(pass, "{}: {}", name, detail);
    }
}

#[test]
fn a_missing_fixture_fails_by_name_and_is_not_a_pass() {
    let nowhere = repo().join("crates").join("no-such-folder");
    let err = conform::check_onestep(&nowhere).unwrap_err();
    assert!(err.starts_with("oracle fixture missing: run python tools/oracle/oracle.py"), "{}", err);
    assert!(conform::check_oracle_fixtures(&nowhere).is_err());
    assert!(conform::check_float_vectors(&nowhere.join("x.json")).is_err());
    assert!(conform::check_js_conformance(&nowhere.join("x.json")).is_err());
    assert!(conform::check_runs(&repo().join("experiments").join("manifests"), &nowhere.join("x.json")).is_err());
}

#[test]
fn number_text_equals_javascript_on_every_vector() {
    expect(conform::check_float_vectors(&reference("float-format-vectors.json")));
}

#[test]
fn javascript_answers_reading_canonical_topology_manifest_inputs() {
    expect_all(conform::check_js_conformance(&reference("js-conformance.json")), 6);
}

#[test]
fn every_exact_law_manifest_gives_the_javascript_digests() {
    expect_all(conform::check_runs(&repo().join("experiments").join("manifests"), &reference("e0-run-digests.json")), 9);
}

// Regression (review of stage 12): with js-conformance.json replaced by `{}`, or with some of its
// parts emptied, every check passed on no cases. The file now states its counts and is checked
// against them, and against a floor, before anything is called agreement.
#[test]
fn an_empty_or_cut_down_answer_file_is_a_failure_not_an_agreement() {
    use scm_model::json::{canonical_json, parse_json_strict, Value};
    let whole = parse_json_strict(&std::fs::read_to_string(reference("js-conformance.json")).unwrap()).unwrap();
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("cut-down-reference");
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("js-conformance.json");
    let file_check_fails = |value: &Value, what: &str| {
        std::fs::write(&path, canonical_json(value).unwrap()).unwrap();
        let checks = conform::check_js_conformance(&path).unwrap();
        let failed: Vec<&Check> = checks.iter().filter(|c| !c.pass).collect();
        assert!(failed.iter().any(|c| c.name == "js-reference-file"), "{}: no failure was reported", what);
    };
    let edited = |f: &dyn Fn(&mut Vec<(String, Value)>)| {
        let mut pairs = whole.as_object().unwrap().clone();
        f(&mut pairs);
        Value::Obj(pairs)
    };
    let set = |pairs: &mut Vec<(String, Value)>, key: &str, value: Value| pairs.iter_mut().find(|(k, _)| k == key).unwrap().1 = value;
    file_check_fails(&Value::Obj(vec![]), "an empty object");
    for part in ["parse", "topology", "shuffled", "resolve", "manifest"] {
        file_check_fails(&edited(&|p| set(p, part, Value::Arr(vec![]))), &format!("part {} emptied", part));
        file_check_fails(&edited(&|p| p.retain(|(k, _)| k != part)), &format!("part {} removed", part));
        // One case dropped: the count the file states is no longer met.
        file_check_fails(
            &edited(&|p| {
                let mut cases = p.iter().find(|(k, _)| k == part).unwrap().1.as_array().unwrap().clone();
                cases.pop();
                set(p, part, Value::Arr(cases));
            }),
            &format!("part {} one case short", part),
        );
    }
    file_check_fails(&edited(&|p| p.retain(|(k, _)| k != "counts")), "counts removed");
    file_check_fails(&edited(&|p| set(p, "schema", Value::str("scm/fixture/js-conformance/0.1"))), "another schema");
    // A file that states zero everywhere and holds nothing: the stated counts are met, the floor is not.
    let zero = Value::obj(vec![("parse", Value::int(0)), ("topology", Value::int(0)), ("shuffled", Value::int(0)), ("resolve", Value::int(0)), ("manifest", Value::int(0))]);
    file_check_fails(
        &edited(&|p| {
            for part in ["parse", "topology", "shuffled", "resolve", "manifest"] {
                set(p, part, Value::Arr(vec![]));
            }
            set(p, "counts", zero.clone());
        }),
        "all parts empty and counts of zero",
    );
    // The whole file, written the same way, passes: the failures above come from the edits.
    std::fs::write(&path, canonical_json(&whole).unwrap()).unwrap();
    expect_all(conform::check_js_conformance(&path), 6);
}
