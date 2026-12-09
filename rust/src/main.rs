//! `orthel-bench-rs` — native Rust verification companion for `orthel-bench`.
//!
//! Subcommands:
//! - `batch`: length-prefixed OTHL v1 request frames on stdin -> response frames on stdout
//! - `fuzz`:  deterministic property + malformed-ABI fuzzer (JSON report on stdout)

mod batch;
mod fuzz;
mod generator;
mod invariants;
mod malformed;
mod rng;

use std::env;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("Usage:");
        eprintln!("  orthel-bench-rs batch");
        eprintln!("  orthel-bench-rs fuzz [--graphs N] [--malformed M] [--seed S]");
        return ExitCode::from(2);
    }

    match args[1].as_str() {
        "batch" => batch::run_batch(),
        "fuzz" => fuzz::run_fuzz(&args[2..]),
        other => {
            eprintln!("Unknown subcommand: {other}");
            ExitCode::from(2)
        }
    }
}
