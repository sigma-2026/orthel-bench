//! Native property fuzzer: ABI roundtrip, determinism, incremental stability, invariants,
//! and malformed binary robustness. Emits one JSON report line on stdout.

use std::panic::{self, AssertUnwindSafe};
use std::process::ExitCode;
use std::time::Instant;

use orthel_abi::{decode_request, decode_response, encode_request, encode_response};
use orthel_core::{layout, Edge, Node};

use crate::generator::generate_random_graph;
use crate::invariants::verify_result_invariants;
use crate::malformed;
use crate::rng::Rng;

pub fn run_fuzz(args: &[String]) -> ExitCode {
    let mut num_graphs: usize = 500;
    let mut num_malformed: usize = 1000;
    let mut seed: u64 = 20261207;
    let mut layered_only = true;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--graphs" if i + 1 < args.len() => {
                num_graphs = args[i + 1].parse().unwrap_or(num_graphs);
                i += 2;
            }
            "--malformed" if i + 1 < args.len() => {
                num_malformed = args[i + 1].parse().unwrap_or(num_malformed);
                i += 2;
            }
            "--seed" if i + 1 < args.len() => {
                seed = args[i + 1].parse().unwrap_or(seed);
                i += 2;
            }
            "--algo" if i + 1 < args.len() => {
                layered_only = args[i + 1] != "all";
                i += 2;
            }
            _ => i += 1,
        }
    }

    let mut rng = Rng::new(seed);
    let started = Instant::now();

    let mut graph_failures: Vec<String> = Vec::new();
    let mut abi_roundtrip_passed = 0usize;
    let mut determinism_passed = 0usize;
    let mut incremental_passed = 0usize;
    let mut slowest_ms = 0.0f64;
    let mut slowest_info = String::new();

    for idx in 0..num_graphs {
        let (graph, options) = generate_random_graph(&mut rng, idx, layered_only);

        // 1. Request ABI roundtrip
        let req_bytes = encode_request(&graph, &options);
        match decode_request(&req_bytes) {
            Ok((g2, o2)) => {
                if g2 != graph || o2 != options {
                    graph_failures.push(format!("case={idx}: request ABI roundtrip mismatch"));
                    continue;
                }
                abi_roundtrip_passed += 1;
            }
            Err(e) => {
                graph_failures.push(format!("case={idx}: decode_request failed: {e:?}"));
                continue;
            }
        }

        // 2. Layout execution + invariants
        let t0 = Instant::now();
        let res1 = match panic::catch_unwind(AssertUnwindSafe(|| layout(&graph, &options))) {
            Ok(Ok(r)) => r,
            Ok(Err(e)) => {
                graph_failures.push(format!("case={idx}: layout returned Err({e:?})"));
                continue;
            }
            Err(_) => {
                graph_failures.push(format!("case={idx}: PANIC in layout()"));
                continue;
            }
        };
        let case_ms = t0.elapsed().as_secs_f64() * 1000.0;
        if case_ms > slowest_ms {
            slowest_ms = case_ms;
            slowest_info = format!(
                "case={idx} n={} e={} algo={:?} layering={:?}",
                graph.nodes.len(),
                graph.edges.len(),
                options.algorithm,
                options.layering_strategy
            );
        }

        if let Err(reason) = verify_result_invariants(&graph, &res1) {
            graph_failures.push(format!(
                "case={idx} (n={}, e={}, algo={:?}): {reason}",
                graph.nodes.len(),
                graph.edges.len(),
                options.algorithm
            ));
            continue;
        }

        // 3. Response ABI roundtrip
        let resp_bytes = encode_response(&res1);
        match decode_response(&resp_bytes) {
            Ok(res_dec) if res_dec == res1 => {}
            Ok(_) => {
                graph_failures.push(format!("case={idx}: response ABI roundtrip value mismatch"));
                continue;
            }
            Err(e) => {
                graph_failures.push(format!("case={idx}: decode_response failed: {e:?}"));
                continue;
            }
        }

        // 4. Strict Determinism (second run must match bit-for-bit)
        match layout(&graph, &options) {
            Ok(res2) if res2 == res1 => {
                determinism_passed += 1;
            }
            Ok(_) => {
                graph_failures.push(format!("case={idx}: non-deterministic layout output"));
                continue;
            }
            Err(e) => {
                graph_failures.push(format!("case={idx}: second layout failed: {e:?}"));
                continue;
            }
        }

        // 5. Incremental Mental-Map pass on ~25% of graphs
        if idx % 4 == 0 && !graph.nodes.is_empty() {
            let mut inc_graph = graph.clone();
            inc_graph.previous_layout = Some(res1.to_previous_layout());
            let new_id = inc_graph.nodes.len() as u32;
            inc_graph.nodes.push(Node::new(new_id, 120.0, 48.0));
            inc_graph
                .edges
                .push(Edge::new(inc_graph.edges.len() as u32, 0, new_id));
            match panic::catch_unwind(AssertUnwindSafe(|| layout(&inc_graph, &options))) {
                Ok(Ok(inc_res)) => {
                    if let Err(reason) = verify_result_invariants(&inc_graph, &inc_res) {
                        graph_failures.push(format!("case={idx} incremental: {reason}"));
                    } else {
                        incremental_passed += 1;
                    }
                }
                Ok(Err(e)) => {
                    graph_failures.push(format!("case={idx} incremental Err({e:?})"));
                }
                Err(_) => {
                    graph_failures.push(format!("case={idx} incremental PANIC"));
                }
            }
        }
    }

    // 6. Malformed binary fuzzing against decode_request + layout
    let sample_valid = malformed::sample_valid_request();

    let mut malformed_panics = 0usize;
    let mut malformed_rejected = 0usize;
    let mut malformed_accepted_safely = 0usize;
    let mut malformed_dos_risks = 0usize;
    let mut slowest_malformed_ms = 0.0f64;

    for m in 0..num_malformed {
        let buf: Vec<u8> = malformed::build_malformed(&mut rng, m, &sample_valid);

        let t_mal = Instant::now();
        let res = panic::catch_unwind(AssertUnwindSafe(|| {
            if let Ok((g, o)) = decode_request(&buf) {
                let _ = layout(&g, &o);
                1u8
            } else {
                0u8
            }
        }));
        let mal_ms = t_mal.elapsed().as_secs_f64() * 1000.0;
        if mal_ms > slowest_malformed_ms {
            slowest_malformed_ms = mal_ms;
        }
        if mal_ms > 250.0 {
            malformed_dos_risks += 1;
        }

        match res {
            Ok(1) => malformed_accepted_safely += 1,
            Ok(_) => malformed_rejected += 1,
            Err(_) => malformed_panics += 1,
        }
    }

    let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;
    let first_failures: Vec<String> = graph_failures.iter().take(10).cloned().collect();
    let escaped_failures: Vec<String> = first_failures
        .iter()
        .map(|s| format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\"")))
        .collect();

    println!(
        "{{\"seed\":{seed},\"algoMode\":\"{}\",\"graphsTested\":{num_graphs},\"abiRoundtripPassed\":{abi_roundtrip_passed},\"determinismPassed\":{determinism_passed},\"incrementalPassed\":{incremental_passed},\"graphFailureCount\":{},\"malformedTested\":{num_malformed},\"malformedRejected\":{malformed_rejected},\"malformedAcceptedSafely\":{malformed_accepted_safely},\"malformedDosRisks\":{malformed_dos_risks},\"malformedPanics\":{malformed_panics},\"elapsedMs\":{elapsed_ms:.2},\"slowestCaseMs\":{slowest_ms:.2},\"slowestMalformedMs\":{slowest_malformed_ms:.2},\"slowestCase\":\"{}\",\"sampleFailures\":[{}]}}",
        if layered_only { "layered" } else { "all" },
        graph_failures.len(),
        slowest_info.replace('"', "\\\""),
        escaped_failures.join(",")
    );

    if graph_failures.is_empty() && malformed_panics == 0 && malformed_dos_risks == 0 {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(1)
    }
}
