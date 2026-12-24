//! scm-model against values stated in the documents (docs/CONTRACTS.md, docs/FOLD.md) and against
//! published SHA-256 test vectors. The larger comparisons with the JavaScript kernel and the Python
//! oracle are in scm-kernel/tests/conformance.rs.

use scm_model::digest::{digest_file_text, digest_jsonl, digest_of, digest_text, is_digest, to_jsonl};
use scm_model::json::{canonical_json, cmp_utf16, normalized, number_text, parse_json_strict, pretty_json, utf16_len, Value};
use scm_model::prng::{hash_string, hex_to_seed, mix_seed, seed_to_hex, Rng};
use scm_model::protocol::{held_out_seeds, is_held_out_seed, is_round_two_train_seed, reserved_seed_refusal, round_two_train_seeds};
use scm_model::sha256::sha256_hex;
use scm_model::topology::*;
use std::cmp::Ordering;
use std::path::PathBuf;

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..")
}

#[test]
fn sha256_published_vectors() {
    assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert_eq!(
        sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
    );
    assert_eq!(sha256_hex(&vec![b'a'; 1_000_000]), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
    // Every padding shape: lengths around the 56-byte and 64-byte edges give 64 hex digits and differ.
    let mut seen = std::collections::BTreeSet::new();
    for len in 0..200 {
        let h = sha256_hex(&vec![0x61; len]);
        assert_eq!(h.len(), 64);
        assert!(seen.insert(h));
    }
}

#[test]
fn digests_stated_in_the_contract() {
    let state = parse_json_strict(r#"{"schema":"scm/state/e0/0.1","bits":"1101000"}"#).unwrap();
    assert_eq!(digest_of(&state).unwrap(), "sha256:1b065a320230d86daf20f8891ccf6125b89a621bc2a0510cfe2a8d7af1357bb5");
    assert_eq!(topology_digest(&fano_topology()), "sha256:35667e1907b45c9f43a9b12a84747cda676f213290e145e2c1be98d35972744e");
    // The digest of the empty input file, as every manifest without inputs declares it.
    let empty = scm_model::manifest::empty_inputs();
    assert_eq!(digest_of(&empty).unwrap(), "sha256:6b43a9613978790338f63f92859a1899f9df4f0b96c97c0b116612c65e614ca5");
    assert!(is_digest("sha256:6b43a9613978790338f63f92859a1899f9df4f0b96c97c0b116612c65e614ca5"));
    assert!(!is_digest("sha256:6B43a9613978790338f63f92859a1899f9df4f0b96c97c0b116612c65e614ca5"));
    assert!(!is_digest("sha256:6b43a9613978790338f63f92859a1899f9df4f0b96c97c0b116612c65e614ca5\n"));
    assert!(!is_digest("sha256:6b43"));
    assert_eq!(digest_file_text("a\r\nb\r\n"), digest_text("a\nb\n"));
    let records = vec![Value::obj(vec![("b", Value::int(1)), ("a", Value::int(2))]), Value::Null];
    assert_eq!(to_jsonl(&records).unwrap(), "{\"a\":2,\"b\":1}\nnull\n");
    assert_eq!(digest_jsonl(&records).unwrap(), digest_text("{\"a\":2,\"b\":1}\nnull\n"));
    assert_eq!(digest_jsonl(&[]).unwrap(), "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
}

#[test]
fn number_text_follows_the_ecmascript_layout() {
    let cases: [(f64, &str); 22] = [
        (0.0, "0"), (-0.0, "0"), (1.0, "1"), (-1.5, "-1.5"), (0.1, "0.1"), (0.1 + 0.2, "0.30000000000000004"),
        (1e21, "1e+21"), (1e20, "100000000000000000000"), (123456789012345680000.0, "123456789012345680000"),
        (1e-6, "0.000001"), (1e-7, "1e-7"), (1.5e-7, "1.5e-7"), (5e-324, "5e-324"), (f64::MAX, "1.7976931348623157e+308"),
        (9007199254740993.0, "9007199254740992"), (1361575103471576.25, "1361575103471576.2"), (4503599627370497.0, "4503599627370497"),
        (1125899906842624.25, "1125899906842624.2"), (1125899906842624.75, "1125899906842624.8"), (100.0, "100"), (0.000035, "0.000035"), (-1e-10, "-1e-10"),
    ];
    for (x, want) in cases {
        assert_eq!(number_text(x), want);
    }
}

#[test]
fn canonical_form_sorts_by_utf16_unit_and_escapes_like_json_stringify() {
    // U+1F600 is the surrogate pair d83d de00, which sorts BEFORE U+E000 in UTF-16 and after it in UTF-8.
    assert_eq!(cmp_utf16("\u{1f600}", "\u{e000}"), Ordering::Less);
    assert_eq!("\u{1f600}".cmp("\u{e000}"), Ordering::Greater);
    assert_eq!(utf16_len("a\u{e9}\u{1f600}"), 4);
    let v = parse_json_strict("{\"\\ud83d\\ude00\":1,\"\\ue000\":2,\"b\":[1.50,-0,1e3],\"a\":\"\\u0001\\n\\\"\\u2028\"}").unwrap();
    assert_eq!(canonical_json(&v).unwrap(), "{\"a\":\"\\u0001\\n\\\"\u{2028}\",\"b\":[1.5,0,1000],\"\u{1f600}\":1,\"\u{e000}\":2}");
    assert_eq!(canonical_json(&Value::Num(f64::NAN)).unwrap_err().code, "E_CANON");
    assert_eq!(canonical_json(&Value::Arr(vec![Value::Num(f64::INFINITY)])).unwrap_err().code, "E_CANON");
    assert_eq!(canonical_json(&normalized(&v).unwrap()).unwrap(), canonical_json(&v).unwrap());
    assert_eq!(pretty_json(&parse_json_strict("{\"b\":[],\"a\":{},\"c\":[1,{\"d\":null}]}").unwrap()).unwrap(), "{\n  \"b\": [],\n  \"a\": {},\n  \"c\": [\n    1,\n    {\n      \"d\": null\n    }\n  ]\n}");
    // Stated difference from JavaScript: half of a surrogate pair is refused, not carried.
    assert_eq!(parse_json_strict("\"\\ud800\"").unwrap_err().code, "E_MANIFEST");
    assert_eq!(parse_json_strict("{\"a\":1,\"a\":1}").unwrap_err().code, "E_MANIFEST");
}

#[test]
fn generator_matches_the_constants_of_the_specification() {
    // docs/FOLD.md: "The constant is the FNV-1a hash of the text shuffled-triple".
    assert_eq!(hash_string("shuffled-triple"), 0x621cca41);
    assert_eq!(hash_string(""), 0x811c9dc5);
    assert_eq!(hex_to_seed("cc000001"), Some(0xcc000001));
    assert_eq!(hex_to_seed("CC000001"), Some(0xcc000001));
    assert_eq!(hex_to_seed(""), None);
    assert_eq!(hex_to_seed("123456789"), None);
    assert_eq!(hex_to_seed("+1"), None);
    assert_eq!(seed_to_hex(1), "00000001");
    // A fork depends only on (seed, tag), not on how many numbers were drawn.
    let mut root = Rng::new(7);
    let mut before = root.fork("x");
    root.uint32();
    let mut after = root.fork("x");
    let mut direct = Rng::new(mix_seed(7, hash_string("x")));
    for _ in 0..50 {
        let v = before.uint32();
        assert_eq!(v, after.uint32());
        assert_eq!(v, direct.uint32());
    }
    let mut r = Rng::new(1);
    for n in 1..200u32 {
        assert!(r.int(n) < n);
        let f = r.next();
        assert!((0.0..1.0).contains(&f));
    }
}

#[test]
fn shuffled_controls_of_the_specification_table() {
    // docs/FOLD.md, "Actual statistics of the seeds named": seed, tries, triples, pairs on 0/1/2/3, digest start.
    let table: [(&str, u32, &str, [u32; 4], &str); 8] = [
        ("cc000001", 7, "123 137 146 247 256 356 457", [3, 15, 3, 0], "sha256:6c52dc7573c7"),
        ("cc000002", 9, "127 134 156 236 247 345 567", [3, 15, 3, 0], "sha256:9784c5b69d2a"),
        ("cc000003", 25, "123 146 157 235 267 347 456", [2, 17, 2, 0], "sha256:e30c4c3d20dd"),
        ("cc000004", 18, "123 147 167 234 257 356 456", [3, 15, 3, 0], "sha256:7745e5a6887e"),
        ("cc000005", 17, "123 145 167 234 257 356 467", [2, 17, 2, 0], "sha256:4cfa7e984243"),
        ("cc000006", 24, "127 146 147 234 256 356 357", [4, 13, 4, 0], "sha256:350e03fc7f73"),
        ("cc000007", 2, "127 136 137 245 246 357 456", [6, 9, 6, 0], "sha256:8d556b48f69f"),
        ("cc000008", 5, "145 146 157 235 236 267 347", [4, 13, 4, 0], "sha256:c8e28fe8cc7a"),
    ];
    for (seed, tries, triples, split, digest_start) in table {
        let (t, took) = shuffled_triple_with_tries(seed).unwrap();
        let text: Vec<String> = t.edges.iter().map(|e| e.iter().map(|p| p.to_string()).collect()).collect();
        assert_eq!(text.join(" "), triples, "seed {}", seed);
        assert_eq!(took, tries, "tries for seed {}", seed);
        assert_eq!(t.id, format!("shuffled-triple-{}", seed));
        let stats = topology_stats(&t);
        assert_eq!(stats.degree, vec![3; 7]);
        let have: Vec<u32> = (0..4).map(|k| stats.pair_coverage.get(&k).copied().unwrap_or(0)).collect();
        assert_eq!(have, split, "seed {}", seed);
        assert!(!stats.every_pair_on_exactly_one_edge && !stats.is_seven_point_plane);
        assert!(topology_digest(&t).starts_with(digest_start), "seed {}", seed);
        assert!(!validate_fano(&t.to_value()).0);
    }
    // "seed cc00000a has one" (a pair on three triples).
    let (t, _) = shuffled_triple_with_tries("cc00000a").unwrap();
    assert!(topology_stats(&t).pair_coverage.get(&3).copied().unwrap_or(0) >= 1);
    // A short seed is the same seed: the id always shows eight digits.
    assert_eq!(shuffled_triple_topology("1").unwrap(), shuffled_triple_topology("00000001").unwrap());
}

#[test]
fn reference_topology_facts() {
    let fano = fano_topology();
    let stats = topology_stats(&fano);
    assert!(stats.is_seven_point_plane && stats.every_pair_on_exactly_one_edge);
    assert_eq!(stats.regular_degree, Some(3));
    assert_eq!(stats.pairs_total, 21);
    let (ok, checks) = validate_fano(&fano.to_value());
    assert!(ok);
    assert_eq!(checks.iter().map(|c| c.name).collect::<Vec<_>>(), FANO_CHECKS);
    assert_eq!(checks[3].detail, "pairs by number of shared edges {\"1\":21}");
    let k7 = k7_topology();
    assert_eq!((k7.edges.len(), k7.arity), (21, 2));
    let (ok, checks) = validate_fano(&k7.to_value());
    assert!(!ok && checks[0].pass && !checks[1].pass);
    let (ok, checks) = validate_fano(&Value::Null);
    assert!(!ok && checks.len() == 4 && checks.iter().all(|c| !c.pass && c.detail.starts_with("E_TOPOLOGY")));
    // make_topology puts edges in canonical order; validate_topology refuses a list that is not.
    let shuffled_order = make_topology("fano-7", 7, 3, &[vec![6, 5, 3], vec![3, 2, 1], vec![1, 4, 5], vec![7, 6, 1], vec![2, 4, 6], vec![7, 5, 2], vec![3, 4, 7]]).unwrap();
    assert_eq!(shuffled_order, fano);
    assert_eq!(make_topology("x", 7, 3, &[vec![1, 2, 2]]).unwrap_err().code, "E_TOPOLOGY");
    assert_eq!(make_topology("x", 300, 3, &[]).unwrap_err().code, "E_TOPOLOGY_SIZE");
    let set = resolve_topology(&Value::Obj(vec![])).unwrap();
    assert_eq!(set.digest, "sha256:cdc498b8760cf88a421d55243db12484329f8de0e0df8c48f4ac0d1ff744a077");
    assert!(set.pair.is_none() && set.triple == Some(fano));
}

#[test]
fn held_out_seeds_are_the_list_of_the_javascript_kernel() {
    let list = held_out_seeds();
    assert_eq!(list.len(), 20);
    assert_eq!(list[0], "bb000001");
    assert_eq!(list[19], "bb000014");
    assert!(is_held_out_seed("bb00000a") && is_held_out_seed("bb000014"));
    assert!(!is_held_out_seed("bb000015") && !is_held_out_seed("bb000000") && !is_held_out_seed("BB000001") && !is_held_out_seed("aa000001"));
    // The same recipe, read from the reference source. If that file changes its list, this fails
    // and the Rust list must be looked at again; it is never widened to let a seed through.
    let path = repo().join("src").join("kernel").join("laws").join("protocol.js");
    let source = std::fs::read_to_string(&path).unwrap_or_else(|_| panic!("reference source missing: {}", path.display()));
    assert!(source.contains("export const PROTOCOL_HELD_OUT_SEEDS = seedList('bb');"), "the held-out list of the reference is no longer seedList('bb')");
    assert!(source.contains("for (let i = 1; i <= 20; i++) out.push(prefix + i.toString(16).padStart(6, '0'));"), "the seed list recipe of the reference changed");
    assert!(source.contains("return PROTOCOL_HELD_OUT_SEEDS.indexOf(seed) >= 0;"), "isHeldOutSeed of the reference changed");

    // Regression (review of stage 12): the reference has a second reserved list, the round-two
    // training seeds, which the first version of this test did not read.
    let train = round_two_train_seeds();
    assert_eq!(train.len(), 20);
    assert_eq!((train[0].as_str(), train[19].as_str()), ("a2000001", "a2000014"));
    assert!(is_round_two_train_seed("a200000a") && !is_round_two_train_seed("a2000015") && !is_round_two_train_seed("a2000000") && !is_round_two_train_seed("A2000001"));
    assert_eq!(reserved_seed_refusal("scm.e1.dissipative", "bb000001").unwrap().0, "E_HELD_OUT_SEED");
    assert_eq!(reserved_seed_refusal("scm.e2.phase", "a2000001").unwrap().0, "E_SEED_NOT_RELEASED");
    // e1-e2-v0.3 (its section 14): the entry is here from the commit that registers the protocol.
    for law in ["scm.e1.dissipative", "scm.e2.phase"] {
        assert_eq!(reserved_seed_refusal(law, "a5000001").unwrap().0, "E_SEED_NOT_RELEASED");
        assert_eq!(reserved_seed_refusal(law, "a5000014").unwrap().0, "E_SEED_NOT_RELEASED");
        assert_eq!(reserved_seed_refusal(law, "b5000001").unwrap().0, "E_HELD_OUT_SEED");
        assert_eq!(reserved_seed_refusal(law, "b5000014").unwrap().0, "E_HELD_OUT_SEED");
        assert!(reserved_seed_refusal(law, "a5000015").is_none() && reserved_seed_refusal(law, "c5000001").is_none() && reserved_seed_refusal(law, "cc000009").is_none());
    }
    assert!(reserved_seed_refusal("scm.e0.fano-fold", "a5000001").is_none());
    assert!(reserved_seed_refusal("scm.e1.dissipative", "aa000001").is_none() && reserved_seed_refusal("scm.e1.dissipative", "cc000001").is_none());
    // The exact law has no held-out split of e1-e2; these two lists are not refused for it.
    assert!(reserved_seed_refusal("scm.e0.fano-fold", "bb000001").is_none() && reserved_seed_refusal("scm.e0.fano-fold", "a2000001").is_none());
    assert!(source.contains("export const PROTOCOL_V02_TRAIN_SEEDS = seedList('a2');"), "the round-two training list of the reference is no longer seedList('a2')");
    assert!(source.contains("export const PROTOCOL_V02_HELD_OUT_SEEDS = PROTOCOL_HELD_OUT_SEEDS;"), "round two of the reference has another held-out list");
    assert!(source.contains("return PROTOCOL_V02_TRAIN_SEEDS.indexOf(seed) >= 0;"), "isRoundTwoTrainSeed of the reference changed");
    assert!(source.contains("return { code: ERR.HELD_OUT_SEED,") && source.contains("return { code: ERR.SEED_NOT_RELEASED,"), "seedRefusal of the reference changed its codes");
    assert!(source.contains("const RELEASE = releaseStatus(RELEASE_GRANTS);"), "the reference reads its release from somewhere else now");
    let contracts = std::fs::read_to_string(repo().join("src").join("kernel").join("contracts.js")).expect("src/kernel/contracts.js");
    assert!(contracts.contains("HELD_OUT_SEED: 'E_HELD_OUT_SEED'") && contracts.contains("SEED_NOT_RELEASED: 'E_SEED_NOT_RELEASED'"), "the two codes of the reference changed");
    // The reference releases seeds through grants; this core reads none and always refuses. While
    // the grant list is empty the two sides agree on every reserved seed. If this line fails, a
    // grant was added: the JavaScript kernel now runs seeds that this core still refuses. That is
    // a stated difference to write down (crates/RUST.md); the Rust lists are not to be narrowed.
    let release_path = repo().join("src").join("kernel").join("protocols").join("release.js");
    let release = std::fs::read_to_string(&release_path).unwrap_or_else(|_| panic!("reference source missing: {}", release_path.display()));
    assert!(release.contains("export const RELEASE_GRANTS = Object.freeze([]);"), "the grant list of the reference is no longer empty: the two sides now differ on reserved seeds");
}

// Regression (review of stage 12): a repeated key was looked for by scanning all earlier keys, so
// an object with very many keys took minutes (100,000 keys: 65 s). It is now found through a set.
#[test]
fn an_object_with_very_many_keys_is_read_in_linear_time() {
    let n = 200_000;
    let mut text = String::with_capacity(n * 12);
    text.push('{');
    for i in 0..n {
        if i > 0 {
            text.push(',');
        }
        text.push_str(&format!("\"k{}\":0", i));
    }
    let twice = format!("{},\"k{}\":1}}", text, n / 2);
    text.push('}');
    let started = std::time::Instant::now();
    let v = parse_json_strict(&text).unwrap();
    assert_eq!(v.as_object().unwrap().len(), n);
    let err = parse_json_strict(&twice).unwrap_err();
    assert_eq!(err.code, "E_MANIFEST");
    assert!(err.message.contains("appears twice"), "{}", err.message);
    // A repeat among the first few keys, and one just past the point where the set takes over.
    assert!(parse_json_strict("{\"a\":1,\"b\":2,\"a\":3}").is_err());
    for at in [15usize, 16, 17, 18, 40] {
        let keys: Vec<String> = (0..at).map(|i| format!("\"k{}\":0", i)).collect();
        assert!(parse_json_strict(&format!("{{{}}}", keys.join(","))).is_ok(), "{} keys", at);
        for again in [0, at / 2, at - 1] {
            assert!(parse_json_strict(&format!("{{{},\"k{}\":1}}", keys.join(","), again)).is_err(), "{} keys, key {} again", at, again);
        }
    }
    // Generous: the scan needed minutes for this size; the set needs well under a second.
    assert!(started.elapsed() < std::time::Duration::from_secs(20), "reading took {:?}", started.elapsed());
}

// The two stated limits of the reader (crates/RUST.md): JavaScript reads past both.
#[test]
fn the_reader_stops_at_its_stated_depth_and_value_count() {
    use scm_model::json::{MAX_DEPTH, MAX_VALUES};
    assert_eq!((MAX_DEPTH, MAX_VALUES), (256, 2_000_000));
    let lists = |d: usize| format!("{}{}", "[".repeat(d), "]".repeat(d));
    let objects = |d: usize| format!("{}[]{}", "{\"a\":".repeat(d - 1), "}".repeat(d - 1));
    assert!(parse_json_strict(&lists(256)).is_ok());
    assert!(parse_json_strict(&objects(256)).is_ok());
    assert_eq!(parse_json_strict(&lists(257)).unwrap_err().code, "E_MANIFEST");
    assert_eq!(parse_json_strict(&objects(257)).unwrap_err().code, "E_MANIFEST");
    assert_eq!(parse_json_strict(&lists(200_000)).unwrap_err().code, "E_MANIFEST");
    // One list and MAX_VALUES - 1 numbers is the most; one more is refused.
    let numbers = |n: usize| format!("[{}]", vec!["0"; n].join(","));
    assert!(parse_json_strict(&numbers(MAX_VALUES - 1)).is_ok());
    let err = parse_json_strict(&numbers(MAX_VALUES)).unwrap_err();
    assert_eq!(err.code, "E_MANIFEST");
    assert!(err.message.contains("more values"), "{}", err.message);
}

// Every reserved family of every protocol in src/kernel/protocols/index.js, seed for seed, against
// what the one door of the reference answered (crates/fixtures/reserved-seeds.json, written by
// crates/tools/gen-laws-fixtures.mjs). The fixture also holds the digests of the files the lists
// come from: when a protocol is added or a list changes, this fails until the fixture is written
// again and the recipes in src/protocol.rs are brought in line. A list is never narrowed.
#[test]
fn reserved_seeds_of_every_protocol_are_refused_as_the_door_refuses_them() {
    use scm_model::protocol::reserved_lists;
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("fixtures").join("reserved-seeds.json");
    let fixture = parse_json_strict(&std::fs::read_to_string(&path).unwrap_or_else(|_| panic!("{} not found", path.display()))).unwrap();
    let list = |v: &Value, k: &str| v.get(k).and_then(Value::as_array).cloned().unwrap_or_else(|| panic!("the fixture has no list {}", k));
    let text = |v: &Value| v.as_str().expect("text").to_string();

    // 1. The sources are the ones the fixture was written from, and no file was added or removed.
    let sources = list(&fixture, "sources");
    assert!(sources.len() >= 11, "the fixture names {} source files", sources.len());
    for s in &sources {
        let file = text(s.get("file").unwrap());
        let on_disk = std::fs::read_to_string(repo().join(&file)).unwrap_or_else(|_| panic!("reference source missing: {}", file));
        assert_eq!(digest_file_text(&on_disk), text(s.get("digest").unwrap()), "{} changed since crates/fixtures/reserved-seeds.json was written: run node crates/tools/gen-laws-fixtures.mjs and look at the difference", file);
    }
    let mut named: Vec<String> = sources.iter().map(|s| text(s.get("file").unwrap())).filter(|f| f.starts_with("src/kernel/protocols/")).collect();
    let mut present: Vec<String> = std::fs::read_dir(repo().join("src").join("kernel").join("protocols"))
        .expect("src/kernel/protocols")
        .map(|e| format!("src/kernel/protocols/{}", e.unwrap().file_name().to_string_lossy()))
        .collect();
    named.sort();
    present.sort();
    assert_eq!(named, present, "the files of src/kernel/protocols are not the ones the fixture was written from");

    // 2. ONE grant exists in the reference: the training grant of e1-e2-v0.3. This core reads no grant and
    //    has no switch. From that grant until the training pass was sealed, the JavaScript door let the
    //    twenty training seeds of e1-e2-v0.3 through for E1 and for E2 (40 pairs) and this core refused them.
    //    Since the seal (SEALED_PASSES of src/kernel/manifest2.js) the door refuses those 40 pairs again, as
    //    spent, for every caller: BOTH SIDES REFUSE, WITH DIFFERENT WORDS. The door says E_SEED_SPENT; this
    //    core reads no seal either and says E_SEED_NOT_RELEASED, as it always did. No list here was narrowed
    //    or changed (crates/RUST.md). A second grant (the held-out grant of that protocol, or a grant of
    //    another) fails this test until the difference it makes is written down here in the same way.
    assert_eq!(fixture.get("grantsEmpty").and_then(Value::as_bool), Some(false), "the fixture was written before the training grant of e1-e2-v0.3: run node crates/tools/gen-laws-fixtures.mjs");
    let grants = std::fs::read_to_string(repo().join("src").join("kernel").join("protocols").join("grants.js")).expect("grants.js");
    let grant_lines: Vec<&str> = grants.lines().filter(|l| !l.trim_start().starts_with("//") && l.contains("protocol:")).collect();
    // Since December 2026 the list may also hold the two grants of kute-utility-v0.1. That protocol covers no
    // law; it reserves the c8 seeds for its corpus. The JavaScript door lets a granted corpus seed through and
    // this core, which reads no grant, still refuses it. Its one pass is sealed since, so the door refuses all
    // 204 corpus seeds as spent for the three laws (612 pairs): again both sides refuse, with different words.
    let known = |l: &&str| l.contains("protocol: 'kute-utility-v0.1'") && (l.contains("split: 'train'") || l.contains("split: 'held-out'"));
    assert!(grant_lines.iter().skip(1).all(|l| known(&l)) && grant_lines.len() <= 3, "a grant this test does not know: {:?}", grant_lines);
    assert!(grant_lines[0].contains("protocol: 'e1-e2-v0.3'") && grant_lines[0].contains("split: 'train'"), "the one grant is not the training grant of e1-e2-v0.3: {}", grant_lines[0]);
    let granted_protocol = list(&fixture, "protocols").into_iter().find(|p| p.get("id").and_then(Value::as_str) == Some("e1-e2-v0.3")).expect("e1-e2-v0.3 in the fixture");
    let granted_seeds: Vec<String> = list(&granted_protocol, "unspentTrain").iter().map(text).collect();
    let granted_laws: Vec<String> = list(&granted_protocol, "laws").iter().map(text).collect();
    assert_eq!((granted_seeds.len(), granted_laws.len()), (20, 2));
    let kute = list(&fixture, "protocols").into_iter().find(|p| p.get("id").and_then(Value::as_str) == Some("kute-utility-v0.1")).expect("kute-utility-v0.1 in the fixture");
    let kute_train: Vec<String> = list(&kute, "unspentTrain").iter().map(text).collect();
    let kute_held: Vec<String> = list(&kute, "heldOut").iter().map(text).collect();
    assert_eq!(kute_train.len() + kute_held.len(), 204);
    let kute_laws = ["scm.e0.fano-fold", "scm.e1.dissipative", "scm.e2.phase"];

    // 3. Seed for seed and law for law: the same code, or no refusal on both sides.
    let laws = list(&fixture, "lawsAsked");
    let seeds = list(&fixture, "seedsAsked");
    assert_eq!(laws.len(), 4);
    assert!(seeds.len() >= 559, "the fixture asks about {} seeds only", seeds.len());
    let refusals = fixture.get("refusals").expect("refusals");
    // A protocol whose file exists and that index.js does not list yet: the door says nothing
    // about its seeds, this core refuses them already. Stated, counted, and never the other way.
    let pending = list(&fixture, "pending");
    let pending_code = |law: &str, seed: &str| -> Option<&'static str> {
        for p in &pending {
            if !list(p, "laws").iter().any(|l| l.as_str() == Some(law)) {
                continue;
            }
            if list(p, "heldOut").iter().any(|s| s.as_str() == Some(seed)) {
                return Some("E_HELD_OUT_SEED");
            }
            if list(p, "unspentTrain").iter().any(|s| s.as_str() == Some(seed)) {
                return Some("E_SEED_NOT_RELEASED");
            }
        }
        None
    };
    let mut refused = 0;
    let mut ahead = 0;
    let mut free = 0;
    let mut granted = 0;
    let mut kute_spent = 0;
    for law in &laws {
        let law = text(law);
        let by_seed = refusals.get(&law).unwrap_or_else(|| panic!("no answers for law {}", law));
        for seed in &seeds {
            let seed = text(seed);
            let door = by_seed.get(&seed).and_then(Value::as_str);
            let got = reserved_seed_refusal(&law, &seed).map(|r| r.0);
            if granted_laws.contains(&law) && granted_seeds.contains(&seed) {
                // granted, then spent in the sealed training pass: the door refuses it as spent, this core as not released
                assert_eq!(door, Some("E_SEED_SPENT"), "law {} seed {}: the fixture was written before the door refused the seeds of the sealed training pass: run node crates/tools/gen-laws-fixtures.mjs", law, seed);
                assert_eq!(got, Some("E_SEED_NOT_RELEASED"), "law {} seed {}: this core must still refuse a granted training seed", law, seed);
                granted += 1;
                continue;
            }
            let kute_word = if kute_held.contains(&seed) { Some("E_HELD_OUT_SEED") } else if kute_train.contains(&seed) { Some("E_SEED_NOT_RELEASED") } else { None };
            if kute_word.is_some() && kute_laws.contains(&law.as_str()) {
                // spent in the sealed pass at the door; this core keeps the word it always had
                assert_eq!(door, Some("E_SEED_SPENT"), "law {} seed {}: the fixture was written before the KUTE pass was sealed: run node crates/tools/gen-laws-fixtures.mjs", law, seed);
                assert_eq!(got, kute_word, "law {} seed {}: this core must still refuse a KUTE corpus seed", law, seed);
                kute_spent += 1;
                continue;
            }
            let want = door.or_else(|| pending_code(&law, &seed));
            assert_eq!(got, want, "law {} seed {}", law, seed);
            match (door, want) {
                (Some(_), _) => refused += 1,
                (None, Some(_)) => ahead += 1,
                _ => free += 1,
            }
        }
    }
    // 1,092 pairs with every protocol of today registered: 932 before e4-v0.1 was listed, its 80, and the 80
    // of e1-e2-v0.3 (twenty training and twenty held-out seeds, for E1 and for E2). History of the comment:
    // 932 pairs with every protocol of that day registered and e4-v0.1 pending (80 more, all "ahead");
    // once index.js lists e4-v0.1 the door refuses those 80 too and "ahead" is 0.
    // From the training grant of e1-e2-v0.3 to the seal of its training pass, 40 of the 1,092 were refused here
    // and not by the door. Since the seal all 1,092 are refused on both sides; for those 40 the door says
    // E_SEED_SPENT and this core says E_SEED_NOT_RELEASED.
    assert_eq!(granted, 40, "the sealed training pass of e1-e2-v0.3 spent twenty seeds for two laws");
    assert_eq!(kute_spent, 612, "the sealed KUTE pass spent 204 seeds for three laws");
    assert_eq!(refused + ahead + granted + kute_spent, 204 + 344 + 344 + 40 + 80 + 80, "the number of refused (law, seed) pairs changed: {} by the door with the same code, {} here ahead of the door, {} on both sides with different codes (spent at the door, not released here)", refused, ahead, granted);
    assert!(free > 0);
    println!("reserved seeds: {} (law, seed) pairs refused as the door refuses them, {} refused here ahead of the door (pending protocols: {}), {} refused on both sides with different words (E_SEED_SPENT at the door since the training pass of e1-e2-v0.3 was sealed, E_SEED_NOT_RELEASED here), {} not refused on either side", refused, ahead, pending.len(), granted, free);

    // 4. This core refuses nothing the fixture did not ask about, and every list of the reference
    //    that is refused for some law has an entry here.
    let asked: Vec<String> = seeds.iter().map(text).collect();
    for r in reserved_lists() {
        for seed in r.held_out.iter().chain(r.train.iter()) {
            assert!(asked.contains(seed), "{} of {} is refused here and the fixture never asked about it", seed, r.protocol);
        }
    }
    for p in list(&fixture, "protocols").into_iter().chain(pending.clone()) {
        let id = text(p.get("id").unwrap());
        let reserves = !list(&p, "heldOut").is_empty() || !list(&p, "unspentTrain").is_empty();
        let here = reserved_lists().into_iter().find(|r| r.protocol == id);
        if !reserves || id == "e1-e2-v0.1" {
            continue; // e1-e2-v0.1 shares its held-out list with e1-e2-v0.2, which has the entry
        }
        let here = here.unwrap_or_else(|| panic!("protocol {} reserves seeds and has no entry in protocol.rs", id));
        assert_eq!(here.held_out, list(&p, "heldOut").iter().map(text).collect::<Vec<_>>(), "held-out list of {}", id);
        assert_eq!(here.train, list(&p, "unspentTrain").iter().map(text).collect::<Vec<_>>(), "training list of {}", id);
        assert_eq!(here.laws.iter().map(|l| l.to_string()).collect::<Vec<_>>(), list(&p, "laws").iter().map(text).collect::<Vec<_>>(), "laws of {}", id);
    }
}
