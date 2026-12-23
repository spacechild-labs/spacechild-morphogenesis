//! Seeds that protocols reserve. The lists are the ones in src/kernel/laws/protocol.js
//! (`PROTOCOL_HELD_OUT_SEEDS = seedList('bb')` and `PROTOCOL_V02_TRAIN_SEEDS = seedList('a2')`,
//! twenty seeds each); a test reads that file and fails if the two sides drift apart.
//!
//! The JavaScript kernel can release seeds through grants in src/kernel/protocols/release.js. This
//! core reads no grant and has no switch: both lists are always refused here for a law that is not
//! bit-exact. If a grant is ever added there, the two sides differ on purpose (JavaScript runs,
//! this core still refuses), and the test that reads release.js fails so that someone looks.

/// How many seeds a protocol list holds.
pub const SEED_LIST_LENGTH: u32 = 20;
/// The two leading hex digits of the held-out seeds of protocols e1-e2-v0.1 and e1-e2-v0.2.
pub const HELD_OUT_PREFIX: &str = "bb";
/// The two leading hex digits of the round-two training seeds of protocol e1-e2-v0.2.
pub const ROUND_TWO_TRAIN_PREFIX: &str = "a2";

/// The seed list for a two-digit prefix: prefix + 000001 .. prefix + 000014 (hex), twenty seeds.
pub fn seed_list(prefix: &str) -> Vec<String> {
    (1..=SEED_LIST_LENGTH).map(|i| format!("{}{:06x}", prefix, i)).collect()
}

/// The twenty held-out seeds, `bb000001` to `bb000014`.
pub fn held_out_seeds() -> Vec<String> {
    seed_list(HELD_OUT_PREFIX)
}

/// The twenty round-two training seeds, `a2000001` to `a2000014`.
pub fn round_two_train_seeds() -> Vec<String> {
    seed_list(ROUND_TWO_TRAIN_PREFIX)
}

/// True for a seed that the E1/E2 protocols hold out. Refused for every law that is not bit-exact.
pub fn is_held_out_seed(seed: &str) -> bool {
    held_out_seeds().iter().any(|s| s == seed)
}

/// True for a round-two training seed. Refused for every law that is not bit-exact.
pub fn is_round_two_train_seed(seed: &str) -> bool {
    round_two_train_seeds().iter().any(|s| s == seed)
}

/// Why a seed is refused for a law that is not bit-exact: the code and the words, or None.
/// The same order as `seedRefusal` of the reference: the held-out list first, then round two.
pub fn reserved_seed_refusal(seed: &str) -> Option<(&'static str, String)> {
    if is_held_out_seed(seed) {
        return Some((
            crate::error::code::HELD_OUT_SEED,
            format!("seed {} is a held-out seed of protocols e1-e2-v0.1 and e1-e2-v0.2; it is reserved and is not run", seed),
        ));
    }
    if is_round_two_train_seed(seed) {
        return Some((
            crate::error::code::SEED_NOT_RELEASED,
            format!("seed {} is a round-two training seed of protocol e1-e2-v0.2; the Rust core reads no release grant and does not run it", seed),
        ));
    }
    None
}
