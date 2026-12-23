//! The project's own pseudo-random generator, as docs/FOLD.md ("The shuffled control") states it.
//! All arithmetic is on unsigned 32-bit whole numbers, wrapping. The exact part uses it to draw a
//! shuffled control topology; the continuous laws draw their weights, starts and frequencies from it
//! (docs/LAWS.md, sections 3 and 6).

/// FNV-1a hash of a text to a u32, over its UTF-16 code units.
pub fn hash_string(s: &str) -> u32 {
    let mut h: u32 = 0x811c9dc5;
    for unit in s.encode_utf16() {
        h ^= unit as u32;
        h = h.wrapping_mul(0x01000193);
    }
    h
}

/// Mix two u32 values into one.
pub fn mix_seed(a: u32, b: u32) -> u32 {
    let mut h = a ^ b.wrapping_add(0x9e3779b9).wrapping_mul(0x85ebca6b);
    h ^= h >> 15;
    h = h.wrapping_mul(0x2c1b3c6d);
    h ^= h >> 12;
    h = h.wrapping_mul(0x297a2d39);
    h ^= h >> 15;
    h
}

/// 1 to 8 hex digits (either case) to a u32. None for anything else.
pub fn hex_to_seed(hex: &str) -> Option<u32> {
    if hex.is_empty() || hex.len() > 8 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    u32::from_str_radix(hex, 16).ok()
}

/// u32 to 8 lower-case hex digits.
pub fn seed_to_hex(seed: u32) -> String {
    format!("{:08x}", seed)
}

/// sfc32, seeded from one u32; the first 12 draws are thrown away.
#[derive(Debug, Clone)]
pub struct Rng {
    seed: u32,
    a: u32,
    b: u32,
    c: u32,
    d: u32,
}

impl Rng {
    pub fn new(seed: u32) -> Rng {
        let mut r = Rng { seed, a: seed, b: mix_seed(seed, 0x243f6a88), c: mix_seed(seed, 0xb7e15162), d: 1 };
        for _ in 0..12 {
            r.uint32();
        }
        r
    }
    pub fn seed(&self) -> u32 {
        self.seed
    }
    /// A whole number in 0..2^32-1.
    pub fn uint32(&mut self) -> u32 {
        let t = self.a.wrapping_add(self.b).wrapping_add(self.d);
        self.d = self.d.wrapping_add(1);
        self.a = self.b ^ (self.b >> 9);
        self.b = self.c.wrapping_add(self.c << 3);
        self.c = self.c.rotate_left(21);
        self.c = self.c.wrapping_add(t);
        t
    }
    /// A double in [0, 1).
    pub fn next(&mut self) -> f64 {
        self.uint32() as f64 / 4294967296.0
    }
    /// `lo + (hi - lo) * next()`: the difference, the product, the sum, in that order.
    pub fn range(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.next()
    }
    /// A whole number in 0..n-1: the whole part of next() * n, in double precision.
    pub fn int(&mut self, n: u32) -> u32 {
        (self.next() * n as f64).floor() as u32
    }
    /// An independent stream that depends only on (seed, tag), not on how many numbers were drawn.
    pub fn fork(&self, tag: &str) -> Rng {
        Rng::new(mix_seed(self.seed, hash_string(tag)))
    }
}
