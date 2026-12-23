//! The fixed sine and the wrap of docs/LAWS.md, section 4. Only `+ - * /` and `floor` are used, in
//! the order the text gives, with no fused multiply-add (Rust never contracts `a * b + c` on its
//! own, and `mul_add` is not called anywhere in these crates).
//!
//! `dsin` is a polynomial, not the true sine. The angle helpers of the measures (datan2, order
//! parameter, winding) are not here: the Rust core computes states, not measures.

pub const PI: f64 = std::f64::consts::PI;
pub const TAU: f64 = std::f64::consts::TAU;
pub const HALF_PI: f64 = std::f64::consts::FRAC_PI_2;

/// `x - TAU * floor(x / TAU + 0.5)`: into [-PI, PI).
pub fn wrap(x: f64) -> f64 {
    x - TAU * (x / TAU + 0.5).floor()
}

/// The sine of section 4.3: reduce, fold into [-HALF_PI, HALF_PI], then the series to r^15.
pub fn dsin(x: f64) -> f64 {
    let k = (x / TAU + 0.5).floor();
    let mut r = x - TAU * k;
    if r > HALF_PI {
        r = PI - r;
    } else if r < -HALF_PI {
        r = -PI - r;
    }
    let c3 = -(1.0 / 6.0);
    let c5 = 1.0 / 120.0;
    let c7 = -(1.0 / 5040.0);
    let c9 = 1.0 / 362880.0;
    let c11 = -(1.0 / 39916800.0);
    let c13 = 1.0 / 6227020800.0;
    let c15 = -(1.0 / 1307674368000.0);
    let r2 = r * r;
    let mut p = c15;
    p = c13 + r2 * p;
    p = c11 + r2 * p;
    p = c9 + r2 * p;
    p = c7 + r2 * p;
    p = c5 + r2 * p;
    p = c3 + r2 * p;
    p = 1.0 + r2 * p;
    r * p
}

/// `dsin(x + HALF_PI)`.
pub fn dcos(x: f64) -> f64 {
    dsin(x + HALF_PI)
}
