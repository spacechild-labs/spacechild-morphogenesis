//! The functions the WebAssembly module exports, called natively. The module itself is compared
//! with the JavaScript kernel by crates/tests/rust-laws.test.mjs; here the same code is held to
//! `run_states` of scm-kernel on development seeds, and to the refusal of reserved seeds.
//! One test only: the module keeps one run, so its calls must not interleave.

use scm_kernel::registry::{run_states, validate_manifest};
use scm_model::json::{canonical_json, parse_json_strict, Value};
use scm_model::protocol::reserved_lists;
use std::path::PathBuf;

fn read(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("experiments").join("manifests").join(name);
    parse_json_strict(&std::fs::read_to_string(&path).unwrap_or_else(|_| panic!("{} not found", path.display()))).unwrap()
}
fn with_seed(manifest: &Value, seed: &str) -> Value {
    let mut pairs = manifest.as_object().unwrap().clone();
    pairs.iter_mut().find(|(k, _)| k == "seed").unwrap().1 = Value::str(seed);
    Value::Obj(pairs)
}

#[test]
fn the_exported_functions_step_as_the_kernel_crate_does_and_refuse_reserved_seeds() {
    assert_eq!(scm_wasm::step(), 3);
    assert_eq!(scm_wasm::serialise(), -1);
    assert!(scm_wasm::site(0).is_nan());

    for (file, key) in [("e1-fano.json", "x"), ("e2-fano-chiral-plus.json", "theta"), ("e2-perturbed.json", "theta")] {
        let m = read(file);
        assert!(m.get("seed").and_then(Value::as_str).unwrap().starts_with("dd0000"));
        let inputs = read(&file.replace(".json", ".inputs.json"));
        let want = run_states(validate_manifest(&m, Some(&inputs)).unwrap()).unwrap();
        scm_wasm::set_input(&m, Some(&inputs)).unwrap();
        assert_eq!(scm_wasm::validate(), 0, "{}", scm_wasm::out_text());
        assert_eq!(scm_wasm::init(), 0, "{}", scm_wasm::out_text());
        for (tick, state) in want.states.iter().enumerate() {
            if tick > 0 {
                assert_eq!(scm_wasm::step(), if tick as u32 == scm_wasm::max_ticks() { 1 } else { 0 });
            }
            assert_eq!(scm_wasm::tick() as usize, tick);
            for i in 0..7 {
                assert_eq!(scm_wasm::site(i as u32).to_bits(), state.y[i].to_bits(), "{} tick {} site {}", file, tick, i + 1);
                assert_eq!(scm_wasm::drive(i as u32).to_bits(), state.u[i].to_bits());
            }
        }
        assert_eq!(scm_wasm::step(), 3);
        assert_eq!(scm_wasm::state_digest_text(), 71);
        assert_eq!(scm_wasm::out_text(), want.final_state);
        assert!(scm_wasm::serialise() > 0);
        let state = parse_json_strict(&scm_wasm::out_text()).unwrap();
        assert_eq!(state.get(key).and_then(Value::as_array).map(Vec::len), Some(7));
        assert_eq!(canonical_json(&state).unwrap(), scm_wasm::out_text());
        assert!(scm_wasm::site(7).is_nan());
    }

    // Every reserved seed of every list, for every law of the list this module knows: refused by
    // validate and by init, and then nothing steps.
    let base = [("scm.e0.fano-fold", read("fano-idle.json")), ("scm.e1.dissipative", read("e1-fano.json")), ("scm.e2.phase", read("e2-fano-symmetric.json"))];
    let mut refused = 0;
    for list in reserved_lists() {
        for (law, manifest) in &base {
            if !list.laws.contains(law) {
                continue;
            }
            for (seeds, code) in [(&list.held_out, "E_HELD_OUT_SEED"), (&list.train, "E_SEED_NOT_RELEASED")] {
                for seed in seeds {
                    scm_wasm::set_input(&with_seed(manifest, seed), None).unwrap();
                    assert_eq!(scm_wasm::validate(), 1, "{} {}", law, seed);
                    assert!(scm_wasm::out_text().starts_with(&format!("{}: ", code)), "{} {}: {}", law, seed, scm_wasm::out_text());
                    assert_eq!(scm_wasm::init(), 1);
                    assert_eq!(scm_wasm::step(), 3);
                    refused += 1;
                }
            }
        }
    }
    assert_eq!(refused, 204 + 344 + 344 + 80 + 80); // kute for E0; e1-e2 (v0.2), kute and calibration for E1 and E2; e4 for E1; e1-e2-v0.3 for E1 and E2

    // The exact law validates and is not stepped by this module.
    scm_wasm::set_input(&base[0].1, None).unwrap();
    assert_eq!((scm_wasm::validate(), scm_wasm::init()), (0, 1));
    assert!(scm_wasm::out_text().starts_with("E_NOT_IMPLEMENTED: "));
    // Bytes outside 0..255 and text that is not JSON are refused.
    scm_wasm::in_reset();
    scm_wasm::in_push(300);
    assert_eq!(scm_wasm::validate(), 1);
    assert!(scm_wasm::out_text().starts_with("E_INPUT_SIZE: "));
    scm_wasm::in_reset();
    scm_wasm::in_push(b'{' as u32);
    assert_eq!(scm_wasm::validate(), 1);
    assert_eq!(scm_wasm::out(0), b'E' as u32);
    assert_eq!(scm_wasm::out(scm_wasm::out_len()), 256);
}
