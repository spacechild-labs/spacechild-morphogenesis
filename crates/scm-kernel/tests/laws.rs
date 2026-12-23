//! The continuous laws E1 and E2, as far as the Rust core builds them: states.
//!
//! Two kinds of check, kept apart.
//!   1. Against the words and the worked examples of docs/LAWS.md, section 12 (numbers copied from
//!      the text; development seeds dd000001 to dd000005 and control topology cc000001 only).
//!   2. Against the JavaScript kernel: crates/fixtures/laws-ref.json, written by
//!      crates/tools/gen-laws-fixtures.mjs on development seeds dd0000xx only. Equality of bits is
//!      the bar. Nothing is compared by difference.
//! No reserved seed of any protocol is validated, prepared or stepped in this file.

use scm_kernel::e1::{e1_derivative, E1Law};
use scm_kernel::e2::{e2_derivative, E2Law};
use scm_kernel::flow::{bits_hex, recorded_bits_hex, rk4_step, seeded_weights, Real7, StatesRun};
use scm_kernel::registry::{run_manifest, run_states, validate_manifest, Validated};
use scm_model::detmath::{dcos, dsin, wrap, HALF_PI, PI, TAU};
use scm_model::digest::digest_text;
use scm_model::json::{parse_json_strict, Value};
use scm_model::manifest::{inputs_digest, LawSpec};
use scm_model::prng::{hash_string, hex_to_seed, mix_seed, Rng};
use scm_model::topology::resolve_topology;
use std::path::PathBuf;

fn crates_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
}
fn read_json(path: PathBuf) -> Value {
    parse_json_strict(&std::fs::read_to_string(&path).unwrap_or_else(|_| panic!("{} not found", path.display()))).unwrap()
}
fn fixture() -> Value {
    read_json(crates_dir().join("fixtures").join("laws-ref.json"))
}
fn is_dev_seed(seed: &str) -> bool {
    seed.len() == 8 && seed.starts_with("dd0000") && seed.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn b(hex: &str) -> f64 {
    f64::from_bits(u64::from_str_radix(hex, 16).unwrap())
}

/// A complete manifest for a development seed, with the two digests computed here.
fn manifest(law: &str, seed: &str, dt: f64, ticks: i64, parameters: Vec<(&str, Value)>) -> Value {
    assert!(is_dev_seed(seed), "tests use development seeds only");
    let parameters = Value::obj(parameters);
    let topo = resolve_topology(&parameters).unwrap();
    let e1 = law == "scm.e1.dissipative";
    Value::obj(vec![
        ("schema", Value::str("scm/model/0.1")),
        ("modelId", Value::str("from-the-text")),
        ("lawId", Value::str(law)),
        ("lawVersion", Value::str("0.1.0")),
        ("topologyDigest", Value::str(topo.digest)),
        ("numericMode", Value::str("f64-reference")),
        ("seed", Value::str(seed)),
        ("dt", Value::Num(dt)),
        ("maxTicks", Value::int(ticks)),
        ("parameters", parameters),
        ("inputDigest", Value::str(inputs_digest(&Value::Arr(vec![])).unwrap())),
        ("observationSchema", Value::str("scm/observation/0.1")),
        ("rendererRevision", Value::str("scm-witness-svg/0.1.0")),
        ("kernelRevision", Value::str("scm-js/0.1.0")),
        ("featureSchema", Value::str(if e1 { "scm/features/e1/0.1" } else { "scm/features/e2/0.1" })),
        ("protocolDigest", Value::Null),
    ])
}

fn hex7(values: &[f64; 7]) -> Vec<String> {
    values.iter().map(|v| recorded_bits_hex(*v)).collect()
}

// ---------------------------------------------------------------- 1. docs/LAWS.md, section 12

#[test]
fn text_12_1_the_generator() {
    assert_eq!(hash_string("weights"), 0xb6d9f7fe);
    assert_eq!(hash_string("init"), 0x16b1d373);
    assert_eq!(hash_string("omega"), 0x8a3fbe28);
    assert_eq!(hash_string("shuffled-triple"), 0x621cca41);
    assert_eq!(hash_string(""), 0x811c9dc5);
    assert_eq!(hash_string("a"), 0xe40c292c);
    assert_eq!(mix_seed(0, 0), 0xf635c4d0);
    assert_eq!(mix_seed(1, 2), 0x4170848c);
    assert_eq!(mix_seed(0xffffffff, 0xffffffff), 0xde072afa);
    assert_eq!(mix_seed(0xdd000001, 0x243f6a88), 0x354f98de);
    assert_eq!(mix_seed(0xdd000001, 0xb7e15162), 0x25fdc6fa);
    let mut r = Rng::new(0xdd000001);
    let draws: Vec<u32> = (0..5).map(|_| r.uint32()).collect();
    assert_eq!(draws, [0x80c9d5fa, 0x1eb6cbe6, 0xb7f80637, 0x238a23a8, 0x23b72ad3]);
    let mut r = Rng::new(0xdd000001);
    assert_eq!((r.next(), r.next(), r.next()), (0.5030797705985606, 0.11997675290331244, 0.718628300121054));
    let mut r = Rng::new(0xdd000002);
    assert_eq!((r.next(), r.next(), r.next()), (0.1254013169091195, 0.5571617283858359, 0.09200667566619813));
    // The three streams of each development seed: the seed of the fork and its first three draws.
    let streams: [(u32, &str, u32, [u32; 3]); 15] = [
        (0xdd000001, "weights", 0xf0a33d9d, [0x0ca3214b, 0xee05aeee, 0xd702071f]),
        (0xdd000001, "init", 0x0349f06a, [0x1a04e8b0, 0x93e5b035, 0xdc14eb09]),
        (0xdd000001, "omega", 0xe541f42b, [0x6e820c96, 0x7dcf4298, 0x02500fba]),
        (0xdd000002, "weights", 0x413fb335, [0x7c69187a, 0x0726aee2, 0xf8285956]),
        (0xdd000002, "init", 0x76c92029, [0x577dc97a, 0x1cfd5b9f, 0xdf7a4470]),
        (0xdd000002, "omega", 0xf2c76865, [0xa7b71f3c, 0xdf2fcd0c, 0x6d31f0e2]),
        (0xdd000003, "weights", 0xb855c663, [0xace031a6, 0x6464c45a, 0xe19166f7]),
        (0xdd000003, "init", 0x92ebcc61, [0xf12333b9, 0x33e6f647, 0xa9f4dfb4]),
        (0xdd000003, "omega", 0xbb17be04, [0x116d1806, 0xfc9415f4, 0xdabece99]),
        (0xdd000004, "weights", 0x17c2a62f, [0x6ad98ae3, 0x0e3250ae, 0xcfe9dc8a]),
        (0xdd000004, "init", 0x26199f4e, [0xe69650dc, 0x411accab, 0x053a9a68]),
        (0xdd000004, "omega", 0xef2aa061, [0x899331b4, 0xc1646534, 0x19d14d8b]),
        (0xdd000005, "weights", 0x8b9a4abd, [0x4f7d8948, 0x49b3b9d5, 0x9566d1bf]),
        (0xdd000005, "init", 0x5db6b868, [0x7188875c, 0xe3c2caf7, 0x8060f968]),
        (0xdd000005, "omega", 0xa6bc380d, [0x78ed238a, 0x034a4fd7, 0x38b5ec12]),
    ];
    for (seed, name, fork_seed, draws) in streams {
        let mut f = Rng::new(seed).fork(name);
        assert_eq!(f.seed(), fork_seed, "{:08x} {}", seed, name);
        assert_eq!([f.uint32(), f.uint32(), f.uint32()], draws, "{:08x} {}", seed, name);
    }
    // Forking draws nothing and does not depend on what was drawn before.
    let mut root = Rng::new(0xdd000001);
    root.next();
    root.next();
    assert_eq!(root.fork("init").uint32(), 0x1a04e8b0);
    // Weights of seven triples.
    let weights: [(u32, [f64; 7]); 5] = [
        (0xdd000001, [-1., 1., -1., 1., -1., 1., 1.]),
        (0xdd000002, [1., -1., -1., 1., 1., 1., -1.]),
        (0xdd000003, [1., -1., -1., 1., -1., 1., -1.]),
        (0xdd000004, [1., 1., 1., -1., -1., 1., -1.]),
        (0xdd000005, [1., -1., 1., 1., -1., 1., -1.]),
    ];
    for (seed, want) in weights {
        assert_eq!(seeded_weights(seed, 7, "seeded-balanced"), want, "{:08x}", seed);
    }
    assert_eq!(seeded_weights(0xdd000001, 7, "all-plus"), [1.0; 7]);
    assert_eq!(seeded_weights(0xdd000001, 7, "all-minus"), [-1.0; 7]);
    // range on the init and omega streams of dd000001.
    let mut r = Rng::new(0xdd000001).fork("init");
    let e1_start: Vec<String> = (0..7).map(|_| bits_hex(r.range(-0.5, 0.5))).collect();
    assert_eq!(e1_start, ["bfd97ec5d4000000", "3fb3e5b035000000", "3fd7053ac2400000", "3fdb5de60a800000", "3fc629f710800000", "3fc34f6349800000", "3fcaca222f000000"]);
    let mut r = Rng::new(0xdd000001).fork("init");
    let e2_start: Vec<String> = (0..7).map(|_| bits_hex(r.range(-PI, PI))).collect();
    assert_eq!(e2_start, ["c004061d87256f7e", "3fdf41259a4434c8", "4002148819fdfb72", "40057e6b7e040050", "3ff168525f344e60", "3fee550e32b83a20", "3ff50a5d900045ac"]);
    let mut r = Rng::new(0xdd000001).fork("omega");
    let omega: Vec<String> = (0..7).map(|_| bits_hex(r.range(-1.0, 1.0))).collect();
    assert_eq!(omega, ["bfc17df36a000000", "bf9185eb40000000", "bfef6bfc11800000", "3fecffe5b6c00000", "bfc2b370f1000000", "bfe2c8c81f800000", "3fda4dfb26000000"]);
}

#[test]
fn text_4_and_12_2_the_sine() {
    assert_eq!((bits_hex(PI), bits_hex(TAU), bits_hex(HALF_PI)), ("400921fb54442d18".into(), "401921fb54442d18".into(), "3ff921fb54442d18".into()));
    let table: [(f64, &str); 15] = [
        (0.0, "0000000000000000"),
        (1e-9, "3e112e0be826d695"),
        (0.5, "3fdeaee8744b05f0"),
        (0.7853981633974483, "3fe6a09e667f3bcc"),
        (1.0, "3feaed548f090cd5"),
        (1.5707963267948966, "3fefffffffff2c12"),
        (2.0, "3fed18f6ead1b356"),
        (3.0, "3fc210386db6d557"),
        (3.141592653589793, "0000000000000000"),
        (4.0, "bfe837b9dddc1ead"),
        (-2.5, "bfe326af0dcfcaaf"),
        (10.0, "bfe1689ef5f34f55"),
        (-10.0, "3fe1689ef5f34f55"),
        (100.0, "bfe03425b78c4d99"),
        (-1000.0, "bfea75cc150a20b4"),
    ];
    for (x, want) in table {
        assert_eq!(bits_hex(dsin(x)), want, "dsin({})", x);
    }
    assert_eq!(bits_hex(dcos(0.0)), "3fefffffffff2c12");
    assert_eq!(bits_hex(dcos(1.0)), "3fe14a280fb5068b");
    assert_eq!(bits_hex(dcos(PI)), "bfefffffffff2c12");
    for (x, want) in [(3.0, "4008000000000000"), (4.0, "c00243f6a8885a30"), (-4.0, "400243f6a8885a30"), (7.0, "3fe6f0255dde9740"), (100.0, "bfe0fdaa22168c00"), (PI, "c00921fb54442d18"), (-PI, "c00921fb54442d18")] {
        assert_eq!(bits_hex(wrap(x)), want, "wrap({})", x);
    }
}

fn s13_e1(seed: &str, more: Vec<(&str, Value)>) -> Value {
    let mut p = vec![("alpha", Value::int(1)), ("beta", Value::Num(0.3)), ("gamma", Value::Num(0.6)), ("pairTopology", Value::str("k7"))];
    p.extend(more);
    manifest("scm.e1.dissipative", seed, 0.01, 200, p)
}
fn s13_e2(seed: &str, more: Vec<(&str, Value)>) -> Value {
    let mut p = vec![("K2", Value::Num(0.3)), ("K3", Value::Num(0.6)), ("pairTopology", Value::str("k7"))];
    p.extend(more);
    manifest("scm.e2.phase", seed, 0.02, 200, p)
}

#[test]
fn text_12_3_one_step_of_e1() {
    let m = s13_e1("dd000001", vec![("tripleTopology", Value::str("fano"))]);
    let model = E1Law.prepare(&m, &resolve_topology(m.get("parameters").unwrap()).unwrap()).unwrap();
    assert_eq!(model.weights, [-1., 1., -1., 1., -1., 1., 1.]);
    assert_eq!(hex7(&model.start), ["bfd97ec5d4000000", "3fb3e5b035000000", "3fd7053ac2400000", "3fdb5de60a800000", "3fc629f710800000", "3fc34f6349800000", "3fcaca222f000000"]);
    assert_eq!((bits_hex(0.01 / 2.0), bits_hex(0.01 / 6.0)), ("3f747ae147ae147b".into(), "3f5b4e81b4e81b4f".into()));
    let k1 = e1_derivative(&model, &model.start, &[0.0; 7]);
    assert_eq!(hex7(&k1), ["3fe9ec74dff4aef8", "3fd44912f27ff1e4", "bfabc832f69c0b99", "bfce6e6d840542e4", "3f9984d762ad1ab8", "3fce750eb9b258bf", "3fc726afb9473a09"]);
    let mut y2 = [0.0; 7];
    for i in 0..7 {
        y2[i] = model.start[i] + (0.01 / 2.0) * k1[i];
    }
    assert_eq!((bits_hex(y2[0]), bits_hex(y2[1])), ("bfd93c687fd72736".into(), "3fb44d8cbef851a3".into()));
    // The same seed and strengths on control cc000001: the state of tick 1.
    let m = s13_e1("dd000001", vec![("tripleTopology", Value::str("shuffled-triple")), ("tripleSeed", Value::str("cc000001"))]);
    let model = E1Law.prepare(&m, &resolve_topology(m.get("parameters").unwrap()).unwrap()).unwrap();
    assert_eq!(model.triples, [[0, 1, 2], [0, 2, 6], [0, 3, 5], [1, 3, 6], [1, 4, 5], [2, 4, 5], [3, 4, 6]]);
    let tick1 = rk4_step(|y| e1_derivative(&model, y, &[0.0; 7]), &model.start, 0.01);
    assert_eq!(hex7(&tick1), ["bfd8fdf65b66dc7b", "3fb4c25fef34c5cc", "3fd6ebfe3160eda0", "3fdb40d975edfd2b", "3fc6665bbd7175e4", "3fc3a4f8650420b7", "3fcad7f813d693b5"]);
}

#[test]
fn text_12_4_one_step_of_e2() {
    let m = s13_e2("dd000001", vec![]);
    let model = E2Law.prepare(&m, &resolve_topology(m.get("parameters").unwrap()).unwrap()).unwrap();
    assert_eq!(hex7(&model.start), ["c004061d87256f7e", "3fdf41259a4434c8", "4002148819fdfb72", "40057e6b7e040050", "3ff168525f344e60", "3fee550e32b83a20", "3ff50a5d900045ac"]);
    assert_eq!(hex7(&model.omega), ["bfc17df36a000000", "bf9185eb40000000", "bfef6bfc11800000", "3fecffe5b6c00000", "bfc2b370f1000000", "bfe2c8c81f800000", "3fda4dfb26000000"]);
    assert_eq!((bits_hex(0.02 / 2.0), bits_hex(0.02 / 6.0)), ("3f847ae147ae147b".into(), "3f6b4e81b4e81b4f".into()));
    // The first derivative at site 1 (the text gives it after the last of its three triples).
    let k1 = e2_derivative(&model, &model.start, &[0.0; 7]);
    assert_eq!(bits_hex(k1[0]), "bffcddf8475511b2");
    // The chiral variant: delta = PI / 4. The first derivative, then the state of tick 1.
    let m = s13_e2("dd000001", vec![("deltaMode", Value::str("uniform")), ("delta", Value::Num(0.7853981633974483))]);
    let model = E2Law.prepare(&m, &resolve_topology(m.get("parameters").unwrap()).unwrap()).unwrap();
    let k1 = e2_derivative(&model, &model.start, &[0.0; 7]);
    assert_eq!(hex7(&k1), ["bfef1f616b84eb72", "3ffc19ce880a4756", "bffa5bb3df896b6b", "bfd8355d099bae51", "3fecc76acde73710", "3fd73dbe06c7931d", "3ff568a837a3ac5a"]);
    let tick1 = rk4_step(|y| e2_derivative(&model, y, &[0.0; 7]), &model.start, 0.02);
    assert_eq!(hex7(&tick1), ["c004303ce14ca35a", "3fe0c0a7e1e8cd14", "4001d0319b335c3e", "40056e91da782a3f", "3ff1b20d94245622", "3fee91663231c90b", "3ff577eb15e0ceb9"]);
    assert_eq!(b("3ff0000000000000"), 1.0);
}

// ---------------------------------------------------------------- 2. the JavaScript kernel

/// One line per tick, as crates/tools/gen-laws-fixtures.mjs writes them, and its digest.
fn states_digest(run: &StatesRun) -> String {
    let mut text = String::new();
    for (tick, s) in run.states.iter().enumerate() {
        text.push_str(&format!("{}:{};{};{}\n", tick, hex7(&s.y).join(","), hex7(&s.u).join(","), run.state_digests[tick]));
    }
    digest_text(&text)
}

fn row(v: Option<&Value>) -> Option<(Vec<String>, Vec<String>)> {
    let v = v?;
    if v.is_null() {
        return None;
    }
    let list = |k: &str| v.get(k).and_then(Value::as_array).unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect::<Vec<_>>();
    Some((list("y"), list("u")))
}
fn row_of(s: &Real7) -> (Vec<String>, Vec<String>) {
    (hex7(&s.y), hex7(&s.u))
}

/// Compare one stepped run with the kernel's recorded answer. Returns what differs, in words.
fn compare(name: &str, run: &StatesRun, expect: &Value) -> Vec<String> {
    let mut out = Vec::new();
    let text = |k: &str| expect.get(k).and_then(Value::as_str).unwrap_or("");
    let whole = |k: &str| expect.get(k).and_then(Value::as_whole).unwrap_or(-1);
    if run.status != text("status") {
        out.push(format!("{}: status here {}, kernel {}", name, run.status, text("status")));
    }
    if run.ticks as i64 != whole("ticks") || run.states.len() as i64 != whole("states") {
        out.push(format!("{}: {} ticks and {} states here, kernel {} and {}", name, run.ticks, run.states.len(), whole("ticks"), whole("states")));
    }
    if Some(row_of(&run.states[0])) != row(expect.get("first")) {
        out.push(format!("{}: the state of tick 0 differs", name));
    }
    if run.states.get(1).map(row_of) != row(expect.get("second")) {
        out.push(format!("{}: the state of tick 1 differs", name));
    }
    if Some(row_of(run.states.last().unwrap())) != row(expect.get("last")) {
        out.push(format!("{}: the last state differs", name));
    }
    if states_digest(run) != text("statesDigest") {
        out.push(format!("{}: the states differ somewhere (digest over every tick)", name));
    }
    if run.final_state != text("finalState") {
        out.push(format!("{}: final state digest here {}, kernel {}", name, run.final_state, text("finalState")));
    }
    match &run.trace_digest {
        Some(t) if t != text("trace") => out.push(format!("{}: trace digest here {}, kernel {}", name, t, text("trace"))),
        Some(_) => {}
        None if run.status == "complete" => out.push(format!("{}: a complete run without a trace digest", name)),
        None => {}
    }
    out
}

#[test]
fn states_equal_the_javascript_kernel_bit_for_bit_on_development_seeds() {
    let f = fixture();
    let cases = f.get("cases").and_then(Value::as_array).expect("cases");
    assert_eq!(cases.len() as i64, f.get("counts").unwrap().get("cases").and_then(Value::as_whole).unwrap());
    assert!(cases.len() >= 43, "the fixture holds {} cases only", cases.len());
    let mut problems = Vec::new();
    let (mut complete, mut invalid, mut states, mut traces) = (0, 0, 0, 0);
    let (mut e1, mut e2) = (0, 0);
    for c in cases {
        let name = c.get("name").and_then(Value::as_str).unwrap();
        let m = c.get("manifest").unwrap();
        assert!(is_dev_seed(m.get("seed").and_then(Value::as_str).unwrap()), "{}: not a development seed", name);
        let validated = validate_manifest(m, c.get("inputs")).unwrap_or_else(|e| panic!("{}: refused here: {}", name, e));
        match validated {
            Validated::E1(_) => e1 += 1,
            Validated::E2(_) => e2 += 1,
            Validated::E0(_) => panic!("{}: not a continuous law", name),
        }
        let run = run_states(validated).unwrap();
        states += run.states.len();
        if run.status == "complete" {
            complete += 1
        } else {
            invalid += 1
        }
        if run.trace_digest.is_some() {
            traces += 1
        }
        problems.extend(compare(name, &run, c.get("expect").unwrap()));
    }
    assert!(problems.is_empty(), "{} difference(s) from the JavaScript kernel:\n{}", problems.len(), problems.join("\n"));
    assert!(e1 >= 19 && e2 >= 24 && invalid >= 2, "the fixture lost cases: {} of E1, {} of E2, {} invalid", e1, e2, invalid);
    println!("cases: {} of E1, {} of E2; {} complete, {} ended invalid by overflow; {} states and {} trace digests equal", e1, e2, complete, invalid, states, traces);
}

#[test]
fn every_checked_in_manifest_of_e1_and_e2_gives_the_kernels_states() {
    let f = fixture();
    let list = f.get("manifests").and_then(Value::as_array).expect("manifests");
    // Every E1/E2 manifest on disk is in the fixture or is named there as skipped.
    let dir = crates_dir().join("..").join("experiments").join("manifests");
    let mut on_disk = Vec::new();
    for entry in std::fs::read_dir(&dir).expect("experiments/manifests") {
        let file = entry.unwrap().file_name().to_string_lossy().to_string();
        if !file.ends_with(".json") || file.ends_with(".inputs.json") {
            continue;
        }
        let m = read_json(dir.join(&file));
        if matches!(m.get("lawId").and_then(Value::as_str), Some("scm.e1.dissipative") | Some("scm.e2.phase")) {
            on_disk.push(file);
        }
    }
    on_disk.sort();
    let skipped: Vec<&str> = f.get("skipped").and_then(Value::as_array).unwrap().iter().map(|s| s.get("file").and_then(Value::as_str).unwrap()).collect();
    let mut named: Vec<String> = list.iter().map(|m| m.get("file").and_then(Value::as_str).unwrap().to_string()).chain(skipped.iter().map(|s| s.to_string())).collect();
    named.sort();
    assert_eq!(named, on_disk, "the E1/E2 manifests on disk are not the ones the fixture was written from");
    assert!(list.len() >= 13);
    let mut problems = Vec::new();
    let mut states = 0;
    for entry in list {
        let file = entry.get("file").and_then(Value::as_str).unwrap();
        let m = read_json(dir.join(file));
        assert!(is_dev_seed(m.get("seed").and_then(Value::as_str).unwrap()), "{}: not a development seed", file);
        let inputs = if entry.get("hasInputs").and_then(Value::as_bool) == Some(true) { Some(read_json(dir.join(file.replace(".json", ".inputs.json")))) } else { None };
        let validated = validate_manifest(&m, inputs.as_ref()).unwrap_or_else(|e| panic!("{}: refused here: {}", file, e));
        let run = run_states(validated).unwrap();
        states += run.states.len();
        problems.extend(compare(file, &run, entry.get("expect").unwrap()));
        // A whole run folder of a continuous law is still not made here.
        assert_eq!(run_manifest(&m, inputs.as_ref()).unwrap_err().code, "E_NOT_IMPLEMENTED");
    }
    assert!(problems.is_empty(), "{} difference(s) from the JavaScript kernel:\n{}", problems.len(), problems.join("\n"));
    println!("manifests: {} files, {} skipped, {} states equal", list.len(), skipped.len(), states);
}

#[test]
fn parameters_and_inputs_are_refused_with_the_kernels_codes() {
    let f = fixture();
    let answers = f.get("answers").and_then(Value::as_array).expect("answers");
    assert_eq!(answers.len() as i64, f.get("counts").unwrap().get("answers").and_then(Value::as_whole).unwrap());
    assert!(answers.len() >= 125, "the fixture holds {} answers only", answers.len());
    let mut problems = Vec::new();
    let (mut refused, mut accepted) = (0, 0);
    for a in answers {
        let name = a.get("name").and_then(Value::as_str).unwrap();
        let m = a.get("manifest").unwrap();
        assert!(is_dev_seed(m.get("seed").and_then(Value::as_str).unwrap()), "{}: not a development seed", name);
        let want = a.get("code").and_then(Value::as_str);
        let got = validate_manifest(m, a.get("inputs")).err().map(|e| e.code);
        if got != want {
            problems.push(format!("{}: here {:?}, kernel {:?}", name, got, want));
        } else if want.is_some() {
            refused += 1
        } else {
            accepted += 1
        }
    }
    assert!(problems.is_empty(), "{} answer(s) differ from the JavaScript kernel:\n{}", problems.len(), problems.join("\n"));
    assert!(refused >= 91 && accepted >= 34, "{} refused, {} accepted", refused, accepted);
    println!("answers: {} refused with the same code, {} accepted on both sides", refused, accepted);
}

// ---------------------------------------------------------------- 3. the words of the contract

#[test]
fn a_step_never_changes_the_state_it_was_given_and_a_run_repeats() {
    let m = s13_e2("dd000002", vec![]);
    let a = run_states(validate_manifest(&m, None).unwrap()).unwrap();
    let b = run_states(validate_manifest(&m, None).unwrap()).unwrap();
    assert_eq!(a.states, b.states);
    assert_eq!((a.trace_digest.clone(), a.final_state.clone()), (b.trace_digest, b.final_state));
    assert_eq!(a.states.len(), 201);
    assert_eq!(a.status, "complete");
    assert!(hex_to_seed("dd000002").is_some());
    // Another seed, another run.
    let c = run_states(validate_manifest(&s13_e2("dd000003", vec![]), None).unwrap()).unwrap();
    assert_ne!(a.final_state, c.final_state);
}
