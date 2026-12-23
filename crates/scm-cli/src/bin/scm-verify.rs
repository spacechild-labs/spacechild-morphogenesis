//! scm-verify <run folder | manifest.json inside one> [--files-only]
//!
//! Checks a run folder: the manifest and every recorded file against the digests in result.json,
//! and (unless --files-only) a rerun against the five run digests and the summary.
//! Exit 0 verified; 1 mismatch; 2 rejected input; 3 wrong usage.

fn main() {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    let code = scm_cli::main_scm_verify(&argv, &mut std::io::stdout());
    std::process::exit(code);
}
