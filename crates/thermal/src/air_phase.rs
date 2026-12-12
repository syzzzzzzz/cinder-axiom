//! The regular AIR subdomain of the production sensible/phase pass.
//! Mixed materials, latent heat and discovery-triggering temperatures stay on the host.
use core::{arch::wasm32, slice};

const RESULT: usize = 10;

#[inline(always)]
fn round_js(v: f64) -> f64 {
    let whole = (v as i16) as f64;
    let fraction = v - whole;
    if fraction >= 0.5 { whole + 1.0 }
    else if fraction < -0.5 { whole - 1.0 }
    else if whole == 0.0 { 0.0_f64.copysign(v) }
    else { whole }
}

#[inline(always)]
fn value(temp: i16, frac: f32, face: f32, ambient: f64, inv: f64) -> (f64, f64, f64) {
    let gap = ambient - temp as f64 - frac as f64;
    let reservoir = if gap.abs() < 0.25 { 0.0 } else { gap * 0.004 };
    let delta = face as f64 * inv + reservoir;
    (temp as f64 + frac as f64 + delta, delta, delta - reservoir)
}

#[cfg(target_feature = "simd128")]
#[inline(always)]
fn pair(temp: [i16; 2], frac: [f32; 2], face: [f32; 2], ambient: f64, inv: f64) -> [(f64, f64, f64); 2] {
    use wasm32::*;
    let before = f64x2(temp[0] as f64, temp[1] as f64);
    let f = f64x2(frac[0] as f64, frac[1] as f64);
    let gap = f64x2_sub(f64x2_sub(f64x2_splat(ambient), before), f);
    let reservoir = v128_bitselect(f64x2_mul(gap, f64x2_splat(0.004)), f64x2_splat(0.0),
                                   f64x2_ge(f64x2_abs(gap), f64x2_splat(0.25)));
    let heat = f64x2_mul(f64x2(face[0] as f64, face[1] as f64), f64x2_splat(inv));
    let delta = f64x2_add(heat, reservoir);
    let t = f64x2_add(f64x2_add(before, f), delta);
    let non_reservoir = f64x2_sub(delta, reservoir);
    [
        (f64x2_extract_lane::<0>(t), f64x2_extract_lane::<0>(delta), f64x2_extract_lane::<0>(non_reservoir)),
        (f64x2_extract_lane::<1>(t), f64x2_extract_lane::<1>(delta), f64x2_extract_lane::<1>(non_reservoir)),
    ]
}

fn grow_box(out: &mut [i32], x: i32, y: i32) {
    out[0] = out[0].min(x);
    out[1] = out[1].min(y);
    out[2] = out[2].max(x);
    out[3] = out[3].max(y);
}

/// Returns 1 on commit, 0 on an ineligible tile, negative for an invalid descriptor.
/// # Safety
/// Only the local Wasm arena is accepted. Pointers must be aligned disjoint slices of its known layout.
#[no_mangle]
pub unsafe extern "C" fn air_phase_tile(base: usize, x: usize, y: usize, right: usize, bottom: usize,
                                         inverse: f64, tick: u32) -> i32 {
    let bytes = wasm32::memory_size(0) as u64 * 65536;
    if base != crate::arena_base() || base as u64 + 144 > bytes { return -1; }
    let d = slice::from_raw_parts(base as *const u32, 36);
    let (w, h) = (d[4] as usize, d[5] as usize);
    if w == 0 || h == 0 || w > 32767 || h > 32767 || w*h > 4194304 || x > right || y > bottom ||
        right >= w || bottom >= h || right-x >= 16 || bottom-y >= 16 ||
        !inverse.is_finite() || inverse <= 0.0 ||
        d[0] != 0x54464c58 || d[1] != crate::abi_version() || d[2] != 36 { return -2; }
    let n = w*h;
    let mut expected = base as u64 + 144;
    for (k, span) in [n, 2*n, 4*n, 4*n].iter().enumerate() {
        expected = (expected + 15) & !15;
        if d[16+2*k] as u64 != expected || d[17+2*k] as usize != *span { return -3; }
        expected += *span as u64;
    }
    let extra = (d[13] as u64 + 15) & !15;
    if extra < expected || extra + 12*n as u64 + 4*(RESULT+h) as u64 > bytes { return -4; }
    let latent = slice::from_raw_parts(extra as *const f32, n);
    let last = slice::from_raw_parts_mut((extra + 4*n as u64) as *mut u32, n);
    let previous = slice::from_raw_parts_mut((extra + 8*n as u64) as *mut f32, n);
    let result = slice::from_raw_parts_mut((extra + 12*n as u64) as *mut i32, RESULT);
    let ambient_rows = slice::from_raw_parts((extra + 12*n as u64 + 4*RESULT as u64) as *const f32, h);
    let mat = slice::from_raw_parts(d[16] as *const u8, n);
    let temp = slice::from_raw_parts_mut(d[18] as *mut i16, n);
    let residue = slice::from_raw_parts_mut(d[20] as *mut f32, n);
    let face = slice::from_raw_parts_mut(d[22] as *mut f32, n);
    let mut scratch = [(0.0, 0.0, 0.0); 256];
    let mut next = 0;
    for yy in y..=bottom {
        let row = yy*w;
        let ambient = ambient_rows[yy] as f64;
        if !ambient.is_finite() { return 0; }
        if mat[row+x..=row+right].iter().any(|&m| m != 0) ||
           latent[row+x..=row+right].iter().any(|&latent| latent != 0.0) { return 0; }
        let mut i = row+x;
        #[cfg(target_feature = "simd128")]
        while i < row+right {
            let two = pair([temp[i], temp[i+1]], [residue[i], residue[i+1]], [face[i], face[i+1]], ambient, inverse);
            scratch[next] = two[0];
            scratch[next+1] = two[1];
            next += 2;
            i += 2;
        }
        while i <= row+right {
            scratch[next] = value(temp[i], residue[i], face[i], ambient, inverse);
            next += 1;
            i += 1;
        }
    }
    if scratch[..next].iter().any(|&v| !(-30.0..=300.0).contains(&v.0)) { return 0; }
    result.copy_from_slice(&[right as i32+1, bottom as i32+1, -1, -1,
                             right as i32+1, bottom as i32+1, -1, -1, 0, 0]);
    next = 0;
    for yy in y..=bottom { for xx in x..=right {
        let i = yy*w+xx;
        let (t, delta, heat) = scratch[next];
        next += 1;
        face[i] = 0.0;
        last[i] = tick;
        previous[i] = t as f32;
        if heat.abs() >= 0.25 { grow_box(&mut result[4..8], xx as i32, yy as i32); }
        if delta == 0.0 { continue; }
        let rounded = round_js(t);
        let old = temp[i];
        temp[i] = rounded as i16;
        residue[i] = (t-rounded) as f32;
        result[8] += 1;
        result[9] |= i32::from(old != temp[i]);
        if heat.abs() >= 0.005 && (delta.abs() >= 0.005 || old != temp[i]) {
            grow_box(&mut result[0..4], xx as i32, yy as i32);
        }
    }}
    1
}
