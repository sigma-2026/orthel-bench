//! Seeded random graph + options generator for property fuzzing.

use orthel_core::{
    Direction, Edge, Graph, Group, LabelPlacement, LayeringStrategy, LayoutAlgorithm,
    LayoutOptions, Node, PlacementStrategy, Port, PortConstraint, PortSide,
};

use crate::rng::Rng;

pub fn generate_random_graph(
    rng: &mut Rng,
    case_idx: usize,
    layered_only: bool,
) -> (Graph, LayoutOptions) {
    let n = match case_idx % 12 {
        0 => 0,
        1 => 1,
        2 => rng.range_usize(2, 5),
        3..=6 => rng.range_usize(4, 24),
        7..=9 => rng.range_usize(15, 60),
        10 => rng.range_usize(40, 100),
        _ => rng.range_usize(2, 16),
    };

    let use_groups = n >= 4 && rng.chance(1, 3);
    let mut groups = Vec::new();
    let num_groups = if use_groups { rng.range_usize(1, 4) } else { 0 };
    for g in 1..=num_groups {
        let parent = if g > 1 && rng.chance(1, 2) {
            Some(rng.range_usize(1, g - 1) as u32)
        } else {
            None
        };
        groups.push(match parent {
            Some(p) => Group::with_parent(g as u32, p),
            None => Group::new(g as u32),
        });
    }

    let mut nodes = Vec::with_capacity(n);
    for i in 0..n {
        let w = (rng.f32_range(24.0, 260.0) * 2.0).round() / 2.0;
        let h = (rng.f32_range(20.0, 140.0) * 2.0).round() / 2.0;
        let mut node = Node::new(i as u32, w, h);
        if use_groups && rng.chance(3, 4) {
            node.group_id = Some(rng.range_usize(1, num_groups) as u32);
        }
        node.port_constraint = match rng.range_usize(0, 4) {
            0 => PortConstraint::Free,
            1 => PortConstraint::FixedSide,
            2 => PortConstraint::FixedOrder,
            3 => PortConstraint::FixedPosition,
            _ => PortConstraint::FixedRatio,
        };
        if rng.chance(1, 8) {
            node.layer_hint = Some(rng.range_usize(0, 4) as u32);
        }
        nodes.push(node);
    }

    let mut ports = Vec::new();
    let mut node_ports: Vec<Vec<u32>> = vec![Vec::new(); n];
    if n > 0 && rng.chance(2, 3) {
        for (ni, node) in nodes.iter().enumerate() {
            let pcount = rng.range_usize(0, 4);
            for order in 0..pcount {
                let side = match rng.range_usize(0, 4) {
                    0 => PortSide::Auto,
                    1 => PortSide::North,
                    2 => PortSide::East,
                    3 => PortSide::South,
                    _ => PortSide::West,
                };
                let pid = ports.len() as u32;
                let mut port = Port::new(pid, ni as u32, side, order as u32);
                if node.port_constraint == PortConstraint::FixedPosition {
                    port.offset_x = rng.f32_range(0.0, node.width);
                    port.offset_y = rng.f32_range(0.0, node.height);
                } else if node.port_constraint == PortConstraint::FixedRatio {
                    port.offset_x = (rng.f32_range(0.0, 1.0) * 100.0).round() / 100.0;
                }
                ports.push(port);
                node_ports[ni].push(pid);
            }
        }
    }

    let mut edges = Vec::new();
    if n > 0 {
        let max_edges = (n * 3).min(180);
        let ecount = rng.range_usize(0, max_edges);
        let allow_cycles = rng.chance(1, 2);
        let allow_self_loops = rng.chance(1, 4);
        for eid in 0..ecount {
            let mut src = rng.range_usize(0, n - 1);
            let mut tgt = rng.range_usize(0, n - 1);
            if !allow_self_loops && n > 1 && src == tgt {
                tgt = (tgt + 1) % n;
            }
            if !allow_cycles && src > tgt {
                std::mem::swap(&mut src, &mut tgt);
            }
            let src_port = if !node_ports[src].is_empty() && rng.chance(2, 3) {
                let idx = rng.range_usize(0, node_ports[src].len() - 1);
                Some(node_ports[src][idx])
            } else {
                None
            };
            let tgt_port = if !node_ports[tgt].is_empty() && rng.chance(2, 3) {
                let idx = rng.range_usize(0, node_ports[tgt].len() - 1);
                Some(node_ports[tgt][idx])
            } else {
                None
            };
            let (lw, lh) = if rng.chance(1, 5) {
                (
                    rng.f32_range(24.0, 96.0).round(),
                    rng.f32_range(12.0, 28.0).round(),
                )
            } else {
                (0.0, 0.0)
            };
            let label_placement = match rng.range_usize(0, 2) {
                0 => LabelPlacement::Center,
                1 => LabelPlacement::Head,
                _ => LabelPlacement::Tail,
            };
            edges.push(Edge {
                id: eid as u32,
                source_node: src as u32,
                source_port: src_port,
                target_node: tgt as u32,
                target_port: tgt_port,
                label_width: lw,
                label_height: lh,
                label_placement,
            });
        }
    }

    let direction = match rng.range_usize(0, 3) {
        0 => Direction::Right,
        1 => Direction::Down,
        2 => Direction::Left,
        _ => Direction::Up,
    };

    let placement_strategy = if rng.chance(2, 3) {
        PlacementStrategy::Balanced
    } else {
        PlacementStrategy::Compact
    };

    let layering_strategy = if rng.chance(2, 3) {
        LayeringStrategy::NetworkSimplex
    } else {
        LayeringStrategy::LongestPath
    };

    // Exercise Layered heavily (or exclusively when --algo layered)
    let algorithm = if layered_only {
        LayoutAlgorithm::Layered
    } else {
        match rng.range_usize(0, 19) {
            0..=16 => LayoutAlgorithm::Layered,
            17 => LayoutAlgorithm::Tree,
            _ => LayoutAlgorithm::Force,
        }
    };

    let group_padding = rng.f32_range(8.0, 32.0).round();
    let group_padding_top = if rng.chance(1, 3) {
        group_padding + rng.f32_range(8.0, 32.0).round()
    } else {
        0.0
    };
    let aspect_ratio = if rng.chance(1, 3) {
        (rng.f32_range(0.5, 2.5) * 10.0).round() / 10.0
    } else {
        0.0
    };
    let options = LayoutOptions {
        direction,
        node_spacing: rng.f32_range(8.0, 48.0).round(),
        layer_spacing: rng.f32_range(24.0, 96.0).round(),
        edge_spacing: rng.f32_range(4.0, 20.0).round(),
        padding: rng.f32_range(0.0, 40.0).round(),
        group_padding,
        group_padding_top,
        aspect_ratio,
        preserve_model_order: rng.chance(1, 4),
        stability_weight: (rng.f32_range(0.0, 1.0) * 100.0).round() / 100.0,
        crossing_sweeps: rng.range_usize(1, 12) as u32,
        placement_strategy,
        layering_strategy,
        algorithm,
    };

    let graph = Graph {
        nodes,
        ports,
        edges,
        groups,
        previous_layout: None,
    };

    (graph, options)
}
