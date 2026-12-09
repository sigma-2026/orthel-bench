//! Malformed `OTHL` v1 buffer mutation families for FFI/ABI robustness fuzzing.

use orthel_abi::encode_request;
use orthel_core::{Edge, Graph, Group, LayoutOptions, Node, Port, PortSide};

use crate::rng::Rng;

/// A small but feature-rich valid `OTHL` v1 request used as the mutation seed.
pub fn sample_valid_request() -> Vec<u8> {
    let g = Graph {
        nodes: vec![Node::new(0, 100.0, 40.0), Node::new(1, 120.0, 50.0)],
        ports: vec![
            Port::new(0, 0, PortSide::East, 0),
            Port::new(1, 1, PortSide::West, 0),
        ],
        edges: vec![Edge::with_ports(0, 0, 0, 1, 1).with_label(40.0, 16.0)],
        groups: vec![Group::new(1)],
        previous_layout: None,
    };
    encode_request(&g, &LayoutOptions::default())
}

/// Produce the `m`-th malformed buffer (7 mutation families, cycled by `m`).
pub fn build_malformed(rng: &mut Rng, m: usize, sample_valid: &[u8]) -> Vec<u8> {
    match m % 7 {
        0 => Vec::new(),
        1 => {
            // Truncated valid buffer at every prefix
            let cut = m % sample_valid.len().max(1);
            sample_valid[..cut].to_vec()
        }
        2 => {
            // Bit-flipped valid buffer
            let mut b = sample_valid.to_vec();
            let flips = rng.range_usize(1, 6);
            for _ in 0..flips {
                let pos = rng.range_usize(0, b.len() - 1);
                b[pos] ^= 1u8 << (rng.next_u64() % 8);
            }
            b
        }
        3 => {
            // Huge malicious counts in header (OOM bomb test)
            let mut b = sample_valid.to_vec();
            let field_off = 8 + (rng.range_usize(0, 5) * 4);
            if field_off + 4 <= b.len() {
                b[field_off..field_off + 4].copy_from_slice(&u32::MAX.to_le_bytes());
            }
            b
        }
        4 => {
            // NaN / Infinity injected into float bytes
            let mut b = sample_valid.to_vec();
            let pos = rng.range_usize(0, b.len().saturating_sub(4));
            let val = if m.is_multiple_of(2) {
                f32::NAN
            } else {
                f32::INFINITY
            };
            b[pos..pos + 4].copy_from_slice(&val.to_le_bytes());
            b
        }
        5 => {
            // Pure random bytes
            let len = rng.range_usize(1, 256);
            let mut b = vec![0u8; len];
            for byte in &mut b {
                *byte = (rng.next_u64() & 0xFF) as u8;
            }
            b
        }
        _ => {
            // Valid magic + garbage body
            let len = rng.range_usize(4, 128);
            let mut b = vec![0u8; len];
            b[0..4].copy_from_slice(b"OTHL");
            for byte in b.iter_mut().skip(4) {
                *byte = (rng.next_u64() & 0xFF) as u8;
            }
            b
        }
    }
}
