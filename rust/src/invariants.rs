//! Independent geometric invariants checked on every native layout result.

use orthel_core::{Graph, LayoutResult};

pub fn verify_result_invariants(graph: &Graph, res: &LayoutResult) -> Result<(), String> {
    if !res.width.is_finite() || !res.height.is_finite() || res.width < 0.0 || res.height < 0.0 {
        return Err(format!(
            "invalid canvas bounds: {}x{}",
            res.width, res.height
        ));
    }
    if res.nodes.len() != graph.nodes.len() {
        return Err(format!(
            "node count mismatch: got {}, expected {}",
            res.nodes.len(),
            graph.nodes.len()
        ));
    }
    if res.ports.len() != graph.ports.len() {
        return Err(format!(
            "port count mismatch: got {}, expected {}",
            res.ports.len(),
            graph.ports.len()
        ));
    }
    if res.edges.len() != graph.edges.len() {
        return Err(format!(
            "edge count mismatch: got {}, expected {}",
            res.edges.len(),
            graph.edges.len()
        ));
    }

    for n in &res.nodes {
        if !n.x.is_finite() || !n.y.is_finite() || !n.width.is_finite() || !n.height.is_finite() {
            return Err(format!("non-finite node placement id={}", n.id));
        }
    }

    // Check pairwise zero node overlap (with small floating tolerance)
    const EPS: f32 = 1e-2;
    for i in 0..res.nodes.len() {
        let a = &res.nodes[i];
        for j in (i + 1)..res.nodes.len() {
            let b = &res.nodes[j];
            let overlap_x = (a.x + a.width).min(b.x + b.width) - a.x.max(b.x);
            let overlap_y = (a.y + a.height).min(b.y + b.height) - a.y.max(b.y);
            if overlap_x > EPS && overlap_y > EPS {
                return Err(format!(
                    "node overlap between id={} and id={} ({overlap_x:.3}x{overlap_y:.3})",
                    a.id, b.id
                ));
            }
        }
    }

    for p in &res.ports {
        if !p.x.is_finite() || !p.y.is_finite() {
            return Err(format!("non-finite port id={}", p.id));
        }
    }

    // Check strict 90-degree orthogonality and endpoint attachment on every edge
    for (idx, e) in res.edges.iter().enumerate() {
        if e.points.len() < 2 {
            return Err(format!("edge id={} has < 2 points", e.id));
        }
        for pt in &e.points {
            if !pt.x.is_finite() || !pt.y.is_finite() {
                return Err(format!("non-finite point on edge id={}", e.id));
            }
        }
        for w in e.points.windows(2) {
            let dx = (w[0].x - w[1].x).abs();
            let dy = (w[0].y - w[1].y).abs();
            if dx > 1e-2 && dy > 1e-2 {
                return Err(format!(
                    "non-orthogonal segment on edge id={}: ({},{}) -> ({},{})",
                    e.id, w[0].x, w[0].y, w[1].x, w[1].y
                ));
            }
        }
        let orig = &graph.edges[idx];
        let start = e.points[0];
        let end = e.points[e.points.len() - 1];
        if let Some(sp) = orig.source_port {
            let p = &res.ports[sp as usize];
            if (start.x - p.x).abs() > 4.0 || (start.y - p.y).abs() > 4.0 {
                return Err(format!(
                    "edge id={} start detached from port {}",
                    e.id, p.id
                ));
            }
        }
        if let Some(tp) = orig.target_port {
            let p = &res.ports[tp as usize];
            if (end.x - p.x).abs() > 4.0 || (end.y - p.y).abs() > 4.0 {
                return Err(format!("edge id={} end detached from port {}", e.id, p.id));
            }
        }
        if let Some(lbl) = e.label_pos {
            if !lbl.x.is_finite() || !lbl.y.is_finite() {
                return Err(format!("non-finite label_pos on edge id={}", e.id));
            }
        }
    }

    for g in &res.groups {
        if !g.x.is_finite() || !g.y.is_finite() || !g.width.is_finite() || !g.height.is_finite() {
            return Err(format!("non-finite group bounds id={}", g.group_id));
        }
    }
    for (idx, node) in graph.nodes.iter().enumerate() {
        if let Some(gid) = node.group_id {
            if let Some(g) = res.groups.iter().find(|gb| gb.group_id == gid) {
                let np = &res.nodes[idx];
                if np.x < g.x - 1.0
                    || np.y < g.y - 1.0
                    || np.x + np.width > g.x + g.width + 1.0
                    || np.y + np.height > g.y + g.height + 1.0
                {
                    return Err(format!(
                        "node id={} extends outside parent group {}",
                        np.id, gid
                    ));
                }
            }
        }
    }

    Ok(())
}
