//! Incidence structures: the seven-point, seven-line reference, its checks, and the controls.
//! Contract: docs/CONTRACTS.md, section 3. The shuffled control: docs/FOLD.md, "The shuffled control".

use crate::digest::digest_of;
use crate::error::{code, fail, Result};
use crate::json::{canonical_json, utf16_len, Value};
use crate::prng::{hex_to_seed, Rng};
use std::collections::BTreeMap;

pub const SCHEMA_TOPOLOGY: &str = "scm/topology/0.1";
pub const SCHEMA_TOPOLOGY_SET: &str = "scm/topology-set/0.1";
pub const MAX_NODES: i64 = 256;
pub const MAX_EDGES: usize = 1024;
pub const MAX_ARITY: i64 = 3;
pub const MAX_STRING: usize = 256;

/// The seven lines. Line index = position here.
pub const FANO_LINES: [[u8; 3]; 7] = [[1, 2, 3], [1, 4, 5], [1, 6, 7], [2, 4, 6], [2, 5, 7], [3, 4, 7], [3, 5, 6]];

/// A checked topology: points 1..n, every edge ascending, the list in lexicographic order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Topology {
    pub id: String,
    pub n: u32,
    pub arity: u32,
    pub edges: Vec<Vec<u32>>,
}

impl Topology {
    /// Exactly `{schema, id, n, arity, edges}`: the object whose digest is the topology digest.
    pub fn to_value(&self) -> Value {
        Value::obj(vec![
            ("schema", Value::str(SCHEMA_TOPOLOGY)),
            ("id", Value::str(self.id.clone())),
            ("n", Value::int(self.n as i64)),
            ("arity", Value::int(self.arity as i64)),
            ("edges", Value::Arr(self.edges.iter().map(|e| Value::Arr(e.iter().map(|p| Value::int(*p as i64)).collect())).collect())),
        ])
    }
}

/// General check of an untrusted topology object, done before anything runs. First failure wins:
///   E_TOPOLOGY       wrong schema or id; n not a positive whole number
///   E_TOPOLOGY_SIZE  more than 256 points
///   E_TOPOLOGY_SIZE  arity a whole number above 3; E_TOPOLOGY for any other arity that is not 2 or 3
///   E_TOPOLOGY       edges not a list
///   E_TOPOLOGY_SIZE  more than 1,024 edges
///   E_TOPOLOGY       an edge of the wrong size, a point outside 1..n, points not strictly ascending,
///                    edges not distinct and in lexicographic order
pub fn validate_topology(t: &Value) -> Result<Topology> {
    let not_topology = || fail(code::TOPOLOGY, format!("not a {} object", SCHEMA_TOPOLOGY));
    if t.as_object().is_none() || t.get("schema").and_then(Value::as_str) != Some(SCHEMA_TOPOLOGY) {
        return not_topology();
    }
    let id = match t.get("id").and_then(Value::as_str) {
        Some(s) if !s.is_empty() && utf16_len(s) <= MAX_STRING => s.to_string(),
        _ => return fail(code::TOPOLOGY, "id must be a short text"),
    };
    let n = match t.get("n").and_then(Value::as_whole) {
        Some(n) if n >= 1 => n,
        _ => return fail(code::TOPOLOGY, "n must be a positive whole number"),
    };
    if n > MAX_NODES {
        return fail(code::TOPOLOGY_SIZE, format!("more than {} points", MAX_NODES));
    }
    let arity = match t.get("arity").and_then(Value::as_whole) {
        Some(a) if a == 2 || a == 3 => a,
        Some(a) if a > MAX_ARITY => return fail(code::TOPOLOGY_SIZE, format!("arity above {}", MAX_ARITY)),
        _ => return fail(code::TOPOLOGY, "arity must be 2 or 3"),
    };
    let edges_in = match t.get("edges").and_then(Value::as_array) {
        Some(a) => a,
        None => return fail(code::TOPOLOGY, "edges must be a list"),
    };
    if edges_in.len() > MAX_EDGES {
        return fail(code::TOPOLOGY_SIZE, format!("more than {} edges", MAX_EDGES));
    }
    let mut edges: Vec<Vec<u32>> = Vec::with_capacity(edges_in.len());
    for e in edges_in {
        let points = match e.as_array() {
            Some(p) if p.len() as i64 == arity => p,
            _ => return fail(code::TOPOLOGY, format!("every edge must have {} points", arity)),
        };
        let mut edge: Vec<u32> = Vec::with_capacity(points.len());
        for p in points {
            let v = match p.as_whole() {
                Some(v) if v >= 1 && v <= n => v as u32,
                _ => return fail(code::TOPOLOGY, format!("point outside 1..{}", n)),
            };
            if let Some(last) = edge.last() {
                if v <= *last {
                    return fail(code::TOPOLOGY, "an edge must list distinct points in ascending order");
                }
            }
            edge.push(v);
        }
        if let Some(prev) = edges.last() {
            if *prev >= edge {
                return fail(code::TOPOLOGY, "edges must be distinct and in lexicographic order");
            }
        }
        edges.push(edge);
    }
    Ok(Topology { id, n: n as u32, arity: arity as u32, edges })
}

/// Build a topology in canonical form (edges sorted inside and as a list) and check it.
pub fn make_topology(id: &str, n: i64, arity: i64, edges: &[Vec<i64>]) -> Result<Topology> {
    let mut sorted: Vec<Vec<i64>> = edges
        .iter()
        .map(|e| {
            let mut e = e.clone();
            e.sort();
            e
        })
        .collect();
    sorted.sort();
    let value = Value::obj(vec![
        ("schema", Value::str(SCHEMA_TOPOLOGY)),
        ("id", Value::str(id)),
        ("n", Value::int(n)),
        ("arity", Value::int(arity)),
        ("edges", Value::Arr(sorted.iter().map(|e| Value::Arr(e.iter().map(|p| Value::int(*p)).collect())).collect())),
    ]);
    validate_topology(&value)
}

/// The reference: 7 points, the 7 lines. id `fano-7`.
pub fn fano_topology() -> Topology {
    let edges: Vec<Vec<i64>> = FANO_LINES.iter().map(|l| l.iter().map(|p| *p as i64).collect()).collect();
    make_topology("fano-7", 7, 3, &edges).expect("the reference is valid")
}

/// The pairwise projection of the reference: the complete graph on seven points. id `k7-pair-projection`.
pub fn k7_topology() -> Topology {
    let mut edges = Vec::new();
    for i in 1..=7i64 {
        for j in (i + 1)..=7 {
            edges.push(vec![i, j]);
        }
    }
    make_topology("k7-pair-projection", 7, 2, &edges).expect("the complete graph is valid")
}

/// Pair counts: `m[i-1][j-1]` = number of edges that hold both i and j (0 on the diagonal).
pub fn pair_projection(t: &Topology) -> Vec<Vec<u32>> {
    let n = t.n as usize;
    let mut m = vec![vec![0u32; n]; n];
    for e in &t.edges {
        for a in 0..e.len() {
            for b in (a + 1)..e.len() {
                m[e[a] as usize - 1][e[b] as usize - 1] += 1;
                m[e[b] as usize - 1][e[a] as usize - 1] += 1;
            }
        }
    }
    m
}

/// Degree and incidence statistics: what a report states for each control.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TopologyStats {
    pub id: String,
    pub n: u32,
    pub arity: u32,
    pub edge_count: usize,
    /// `degree[i-1]` = edges through point i.
    pub degree: Vec<u32>,
    /// degree -> how many points.
    pub degree_histogram: BTreeMap<u32, u32>,
    /// k -> how many unordered pairs lie on exactly k edges.
    pub pair_coverage: BTreeMap<u32, u32>,
    pub pairs_total: u32,
    pub every_pair_on_exactly_one_edge: bool,
    /// The common degree, or None if points differ.
    pub regular_degree: Option<u32>,
    /// 7 points, 7 triples, degree 3, every pair exactly once.
    pub is_seven_point_plane: bool,
}

pub fn topology_stats(t: &Topology) -> TopologyStats {
    let n = t.n as usize;
    let mut degree = vec![0u32; n];
    for e in &t.edges {
        for p in e {
            degree[*p as usize - 1] += 1;
        }
    }
    let mut degree_histogram = BTreeMap::new();
    for d in &degree {
        *degree_histogram.entry(*d).or_insert(0) += 1;
    }
    let m = pair_projection(t);
    let mut pair_coverage = BTreeMap::new();
    let mut pairs_total = 0u32;
    for i in 0..n {
        for j in (i + 1)..n {
            *pair_coverage.entry(m[i][j]).or_insert(0) += 1;
            pairs_total += 1;
        }
    }
    let every = pairs_total > 0 && pair_coverage.get(&1).copied() == Some(pairs_total);
    let regular = degree.iter().all(|d| *d == degree[0]);
    TopologyStats {
        id: t.id.clone(),
        n: t.n,
        arity: t.arity,
        edge_count: t.edges.len(),
        is_seven_point_plane: t.n == 7 && t.arity == 3 && t.edges.len() == 7 && regular && degree[0] == 3 && every,
        regular_degree: if regular { Some(degree[0]) } else { None },
        degree,
        degree_histogram,
        pair_coverage,
        pairs_total,
        every_pair_on_exactly_one_edge: every,
    }
}

/// One named check of `validate_fano`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Check {
    pub name: &'static str,
    pub pass: bool,
    pub detail: String,
}

pub const FANO_CHECKS: [&str; 4] = ["seven-points", "seven-lines", "each-point-on-three-lines", "each-pair-on-exactly-one-line"];

/// The four combinatorial facts of the reference, each checked on its own. Never fails as a call:
/// an object that is not a topology gives four checks that did not pass, with the refusal as detail.
pub fn validate_fano(t: &Value) -> (bool, Vec<Check>) {
    let topo = match validate_topology(t) {
        Ok(topo) => topo,
        Err(err) => {
            let checks = FANO_CHECKS.iter().map(|name| Check { name, pass: false, detail: err.to_string() }).collect();
            return (false, checks);
        }
    };
    let stats = topology_stats(&topo);
    let coverage = Value::Obj(stats.pair_coverage.iter().map(|(k, v)| (k.to_string(), Value::int(*v as i64))).collect());
    let degrees: Vec<String> = stats.degree.iter().map(|d| d.to_string()).collect();
    let checks = vec![
        Check { name: FANO_CHECKS[0], pass: topo.n == 7, detail: format!("{} points", topo.n) },
        Check { name: FANO_CHECKS[1], pass: topo.arity == 3 && topo.edges.len() == 7, detail: format!("{} edges of {}", topo.edges.len(), topo.arity) },
        Check { name: FANO_CHECKS[2], pass: stats.regular_degree == Some(3), detail: format!("degrees {}", degrees.join(",")) },
        Check {
            name: FANO_CHECKS[3],
            pass: stats.every_pair_on_exactly_one_edge,
            detail: format!("pairs by number of shared edges {}", canonical_json(&coverage).unwrap_or_default()),
        },
    ];
    (checks.iter().all(|c| c.pass), checks)
}

/// How many tries `shuffled_triple_topology` may take before the seed is refused.
pub const SHUFFLE_MAX_TRIES: u32 = 10_000;

/// Seeded shuffled control (docs/FOLD.md): 7 distinct triples on 7 points, every point on exactly 3,
/// but NOT every pair on exactly one. id `shuffled-triple-` + the seed as 8 lower-case hex digits.
/// Returns the topology and the number of tries, counting the one that was kept.
pub fn shuffled_triple_with_tries(seed_hex: &str) -> Result<(Topology, u32)> {
    let seed = match hex_to_seed(seed_hex) {
        Some(s) => s,
        None => return fail(code::PARAM, "a seed must be 1 to 8 hex digits"),
    };
    let mut rng = Rng::new(seed).fork("shuffled-triple");
    for attempt in 1..=SHUFFLE_MAX_TRIES {
        let mut slots: Vec<i64> = Vec::with_capacity(21);
        for p in 1..=7 {
            slots.extend([p, p, p]);
        }
        for i in (1..=20usize).rev() {
            let j = rng.int(i as u32 + 1) as usize;
            slots.swap(i, j);
        }
        let mut edges: Vec<Vec<i64>> = Vec::with_capacity(7);
        for k in 0..7 {
            let mut e = vec![slots[3 * k], slots[3 * k + 1], slots[3 * k + 2]];
            e.sort();
            if e[0] == e[1] || e[1] == e[2] {
                break;
            }
            edges.push(e);
        }
        if edges.len() != 7 {
            continue;
        }
        edges.sort();
        if edges.windows(2).any(|w| w[0] == w[1]) {
            continue;
        }
        let t = make_topology(&format!("shuffled-triple-{:08x}", seed), 7, 3, &edges)?;
        if topology_stats(&t).every_pair_on_exactly_one_edge {
            continue;
        }
        return Ok((t, attempt));
    }
    fail(code::TOPOLOGY, "no shuffled control found for this seed in 10,000 tries")
}

pub fn shuffled_triple_topology(seed_hex: &str) -> Result<Topology> {
    shuffled_triple_with_tries(seed_hex).map(|(t, _)| t)
}

/// Digest of exactly `{schema, id, n, arity, edges}`.
pub fn topology_digest(t: &Topology) -> String {
    digest_of(&t.to_value()).expect("a topology holds whole numbers only")
}

/// The topology choice of a manifest, resolved.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TopologySet {
    pub pair: Option<Topology>,
    pub triple: Option<Topology>,
    pub pair_digest: Option<String>,
    pub triple_digest: Option<String>,
    /// `digest_of({schema:'scm/topology-set/0.1', pair, triple})`: the manifest's topologyDigest.
    pub digest: String,
}

fn is_lower_hex_1_to_8(s: &str) -> bool {
    !s.is_empty() && s.len() <= 8 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Read the topology choice out of manifest parameters. All refusals are E_PARAM, in this order:
/// pairTopology not "none"/"k7"; tripleTopology "shuffled-triple" without a tripleSeed of 1 to 8
/// lower-case hex digits; tripleTopology not one of the three names; a tripleSeed without
/// "shuffled-triple". Defaults: pairTopology "none", tripleTopology "fano".
pub fn resolve_topology(parameters: &Value) -> Result<TopologySet> {
    let pair_kind = parameters.get("pairTopology");
    let triple_kind = parameters.get("tripleTopology");
    let seed = parameters.get("tripleSeed");
    let pair = match pair_kind {
        None => None,
        Some(Value::Str(s)) if s == "none" => None,
        Some(Value::Str(s)) if s == "k7" => Some(k7_topology()),
        _ => return fail(code::PARAM, "pairTopology must be \"none\" or \"k7\""),
    };
    let mut shuffled = false;
    let triple = match triple_kind {
        None => Some(fano_topology()),
        Some(Value::Str(s)) if s == "fano" => Some(fano_topology()),
        Some(Value::Str(s)) if s == "shuffled-triple" => {
            shuffled = true;
            match seed.and_then(Value::as_str) {
                Some(hex) if is_lower_hex_1_to_8(hex) => Some(shuffled_triple_topology(hex)?),
                _ => return fail(code::PARAM, "tripleSeed must be 1 to 8 lower-case hex digits when tripleTopology is \"shuffled-triple\""),
            }
        }
        Some(Value::Str(s)) if s == "none" => None,
        _ => return fail(code::PARAM, "tripleTopology must be \"none\", \"fano\" or \"shuffled-triple\""),
    };
    if !shuffled && seed.is_some() {
        return fail(code::PARAM, "tripleSeed is only allowed with tripleTopology \"shuffled-triple\"");
    }
    let pair_digest = pair.as_ref().map(topology_digest);
    let triple_digest = triple.as_ref().map(topology_digest);
    let opt = |d: &Option<String>| d.as_ref().map(|s| Value::str(s.clone())).unwrap_or(Value::Null);
    let digest = digest_of(&Value::obj(vec![
        ("schema", Value::str(SCHEMA_TOPOLOGY_SET)),
        ("pair", opt(&pair_digest)),
        ("triple", opt(&triple_digest)),
    ]))?;
    Ok(TopologySet { pair, triple, pair_digest, triple_digest, digest })
}
