//! scm-rs validate | run | replay --verify | conform
//!
//! The Rust core's command line for the exact part. It does not replace `node scripts/scm.mjs`,
//! which stays the reference. Exit codes are the same: 0 done; 1 mismatch; 2 rejected input;
//! 3 wrong usage; 4 not complete (a run that ended invalid or incomplete, or a conformance group
//! that could not be run).

fn main() {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    let code = scm_cli::main_scm_rs(&argv, &mut std::io::stdout());
    std::process::exit(code);
}
