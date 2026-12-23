//! Seeds that protocols reserve, and the laws they are refused for.
//!
//! The reference has two places that refuse:
//!   - src/kernel/laws/protocol.js: the held-out seeds (`seedList('bb')`) and the round-two training
//!     seeds (`seedList('a2')`) of protocols e1-e2-v0.1 and e1-e2-v0.2, for E1 and E2;
//!   - src/kernel/manifest2.js (the one door), which reads the seed lists of every other protocol in
//!     src/kernel/protocols/index.js: for each law the protocol covers or reserves, a held-out seed
//!     is E_HELD_OUT_SEED and a training seed that is not spent is E_SEED_NOT_RELEASED.
//!
//! This file states the same lists as recipes. crates/fixtures/reserved-seeds.json is written from
//! the reference by crates/tools/gen-laws-fixtures.mjs; a cargo test compares these recipes with it
//! seed for seed and fails when a protocol source file changed since the fixture was written.
//!
//! The JavaScript kernel can release seeds through grants (src/kernel/protocols/release.js and
//! grants.js). This core reads no grant and has no switch: every list is always refused here. If a
//! grant is ever added there, the two sides differ on purpose (JavaScript runs, this core still
//! refuses), and the tests that read the two grant files fail so that someone looks.
//!
//! e4-v0.1 has its entry here from the day its file appeared in src/kernel/protocols/, which was
//! before index.js listed it. Until it is listed the reference door does not refuse its seeds and
//! this core does; the fixture records such a protocol as "pending" and the test says so.
//!
//! e1-e2-v0.3 has its entry here from the commit that lists it in src/kernel/protocols/index.js, as its
//! text asks (section 14). The families of e1-e2-v0.2 (a2, bb) are retired by that text and stay refused.
//!
//! Not guarded by the reference door and not refused here either: the pattern seeds and control
//! seeds of e3-growth-v0.1 (families a31, b31, cc31, cc32, cc300001). They are seeds of stimulus
//! files of law E3, which this core does not build; they are never run seeds.

pub const LAW_E0: &str = "scm.e0.fano-fold";
pub const LAW_E1: &str = "scm.e1.dissipative";
pub const LAW_E2: &str = "scm.e2.phase";
pub const LAW_E3: &str = "scm.e3.growth";

/// How many seeds an e1-e2 list holds.
pub const SEED_LIST_LENGTH: u32 = 20;
/// The two leading hex digits of the held-out seeds of protocols e1-e2-v0.1 and e1-e2-v0.2.
pub const HELD_OUT_PREFIX: &str = "bb";
/// The two leading hex digits of the round-two training seeds of protocol e1-e2-v0.2.
pub const ROUND_TWO_TRAIN_PREFIX: &str = "a2";

/// `prefix` + the numbers 1..=count in lower-case hex, padded to eight digits in all.
pub fn family(prefix: &str, count: u32) -> Vec<String> {
    let width = 8 - prefix.len();
    (1..=count).map(|i| format!("{}{:0width$x}", prefix, i, width = width)).collect()
}

/// The seed list for a two-digit prefix: prefix + 000001 .. prefix + 000014 (hex), twenty seeds.
pub fn seed_list(prefix: &str) -> Vec<String> {
    family(prefix, SEED_LIST_LENGTH)
}

/// The twenty held-out seeds, `bb000001` to `bb000014`.
pub fn held_out_seeds() -> Vec<String> {
    seed_list(HELD_OUT_PREFIX)
}

/// The twenty round-two training seeds, `a2000001` to `a2000014`.
pub fn round_two_train_seeds() -> Vec<String> {
    seed_list(ROUND_TWO_TRAIN_PREFIX)
}

/// True for a seed that the E1/E2 protocols hold out.
pub fn is_held_out_seed(seed: &str) -> bool {
    held_out_seeds().iter().any(|s| s == seed)
}

/// True for a round-two training seed.
pub fn is_round_two_train_seed(seed: &str) -> bool {
    round_two_train_seeds().iter().any(|s| s == seed)
}

/// What one protocol reserves: for which laws, and which seeds under which of the two codes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reserved {
    pub protocol: &'static str,
    /// The laws the seeds are refused for (the protocol's `reserves`, else its `laws`).
    pub laws: Vec<&'static str>,
    /// Refused with E_HELD_OUT_SEED.
    pub held_out: Vec<String>,
    /// Training seeds that are not spent: refused with E_SEED_NOT_RELEASED.
    pub train: Vec<String>,
}

/// The corpus seeds of kute-utility-v0.1 for the given splits: `c8`, a group digit (0, 1, 2), the
/// split letter (a fit, b select, e evaluation), a length digit (0 short, 1 long), three hex
/// digits from 001. Group by group, split by split, short before long.
fn kute_seeds(splits: &[(char, [u32; 2])]) -> Vec<String> {
    let mut out = Vec::new();
    for digit in ['0', '1', '2'] {
        for (letter, counts) in splits {
            for (length, count) in counts.iter().enumerate() {
                for i in 1..=*count {
                    out.push(format!("c8{}{}{}{:03x}", digit, letter, length, i));
                }
            }
        }
    }
    out
}

/// Every reserved list this core knows, in the order of src/kernel/protocols/index.js. Protocols
/// that reserve no run seed (e0-v0.1, e1-e2-v0.1 whose training seeds are all spent and whose
/// held-out list is the one of e1-e2-v0.2, compose-v0.1) have no entry of their own.
pub fn reserved_lists() -> Vec<Reserved> {
    vec![
        Reserved { protocol: "e1-e2-v0.2", laws: vec![LAW_E1, LAW_E2], held_out: held_out_seeds(), train: round_two_train_seeds() },
        Reserved { protocol: "e3-growth-v0.1", laws: vec![LAW_E3], held_out: family("b3", 20), train: family("a3", 20) },
        Reserved {
            protocol: "kute-utility-v0.1",
            laws: vec![LAW_E0, LAW_E1, LAW_E2],
            held_out: kute_seeds(&[('e', [16, 16])]),
            train: kute_seeds(&[('a', [16, 8]), ('b', [8, 4])]),
        },
        Reserved { protocol: "calibration-v0.1", laws: vec![LAW_E1, LAW_E2], held_out: Vec::new(), train: family("ca", 100) },
        // Run seeds (a4, b4) and draw seeds (a41, b41) of e4-v0.1, an experiment on the unchanged E1.
        Reserved {
            protocol: "e4-v0.1",
            laws: vec![LAW_E1],
            held_out: [family("b4", 20), family("b41", 20)].concat(),
            train: [family("a4", 20), family("a41", 20)].concat(),
        },
        // e1-e2-v0.3: training a5000001..a5000014, held-out b5000001..b5000014 (hex; twenty each), for E1 and
        // E2. Its control seeds (cc000009..cc000010) and its bootstrap seed are not run seeds and are not
        // refused, here or by the reference door. No run of that protocol is made by this core.
        Reserved { protocol: "e1-e2-v0.3", laws: vec![LAW_E1, LAW_E2], held_out: seed_list("b5"), train: seed_list("a5") },
    ]
}

/// Why a seed is refused for a law: the code and the words, or None. A held-out list is looked at
/// before a training list, protocol by protocol. No two lists share a seed, so the order decides
/// nothing today.
pub fn reserved_seed_refusal(law_id: &str, seed: &str) -> Option<(&'static str, String)> {
    for r in reserved_lists() {
        if !r.laws.contains(&law_id) {
            continue;
        }
        if r.held_out.iter().any(|s| s == seed) {
            return Some((
                crate::error::code::HELD_OUT_SEED,
                format!("seed {} is a held-out seed of protocol {}; it is reserved and is not run", seed, r.protocol),
            ));
        }
        if r.train.iter().any(|s| s == seed) {
            return Some((
                crate::error::code::SEED_NOT_RELEASED,
                format!("seed {} is a training seed of protocol {}; the Rust core reads no release grant and does not run it", seed, r.protocol),
            ));
        }
    }
    None
}
