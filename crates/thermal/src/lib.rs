//! ABI v2. All fields and their exclusive bounds are validated before mutable access.
//! Host temperature + fractional residue are added in f64. Flux accumulates in f64,
//! rounded to f32 at exactly the same storage boundaries as ThermalEngine.step.
#![no_std]

use core::{arch::wasm32, slice};
mod air_phase;
mod packet;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { wasm32::unreachable() }

extern "C" { static __heap_base: u8; }

#[no_mangle]
pub extern "C" fn arena_base() -> usize { (core::ptr::addr_of!(__heap_base) as usize + 15) & !15 }
#[no_mangle]
pub extern "C" fn abi_version() -> u32 { 2 }
#[no_mangle]
pub extern "C" fn variant() -> u32 { cfg!(target_feature = "simd128") as u32 }

struct Field<'a> {
    mat: &'a [u8],
    temp: &'a [i16],
    frac: &'a [f32],
    k: &'a [f32],
    stride: usize,
}

struct Journal<'a> {
    labels: &'a mut [u32],
    metal: u8,
    count: usize,
}

impl Journal<'_> {
    #[inline(always)]
    fn record(&mut self, m: &[u8], i: usize, j: usize, south: bool) {
        if m[i] == self.metal || m[j] == self.metal {
            self.labels[self.count] = (i as u32) << 1 | u32::from(south);
            self.count += 1;
        }
    }
}

impl Field<'_> {
    #[inline(always)]
    fn t(&self, i: usize) -> f64 { self.temp[i] as f64 + self.frac[i] as f64 }

    #[inline(always)]
    fn coeff(&self, i: usize, j: usize) -> f64 {
        self.k[self.mat[i] as usize * self.stride + self.mat[j] as usize] as f64
    }

    #[inline(always)]
    fn cell(&self, i: usize, w: usize, east: bool, south: bool, out: &mut [f32], log: &mut Journal<'_>) {
        let t = self.t(i);
        let mut q = 0.;
        if east {
            let diff = self.t(i+1) - t;
            if diff.abs() > 0.125 {
                q = diff * self.coeff(i, i+1);
                log.record(self.mat, i, i+1, false);
                out[i+1] = (out[i+1] as f64 - q) as f32;
            }
        }
        if south {
            let diff = self.t(i+w) - t;
            if diff.abs() > 0.125 {
                let face = diff * self.coeff(i, i+w);
                log.record(self.mat, i, i+w, true);
                q += face;
                out[i+w] = (out[i+w] as f64 - face) as f32;
            }
        }
        out[i] = (out[i] as f64 + q) as f32;
    }

    #[cfg(target_feature = "simd128")]
    #[inline(always)]
    fn pair(&self, i: usize, w: usize, out: &mut [f32], log: &mut Journal<'_>) {
        use wasm32::*;
        let t = |p: usize| f64x2_add(
            f64x2(self.temp[p] as f64, self.temp[p+1] as f64),
            f64x2(self.frac[p] as f64, self.frac[p+1] as f64),
        );
        let center = t(i);
        let de = f64x2_sub(t(i+1), center);
        let ds = f64x2_sub(t(i+w), center);
        let active = f64x2_gt(f64x2_abs(de), f64x2_splat(0.125));
        let active = v128_or(active, f64x2_gt(f64x2_abs(ds), f64x2_splat(0.125)));
        if !v128_any_true(active) {
            out[i] += 0.0;
            out[i+1] += 0.0;
            return;
        }
        let east = f64x2_mul(de, f64x2(self.coeff(i,i+1), self.coeff(i+1,i+2)));
        let south = f64x2_mul(ds, f64x2(self.coeff(i,i+w), self.coeff(i+1,i+1+w)));
        // Neighbour scatters are ordered: lane 0 writes lane 1's starting delta.
        macro_rules! write_lane {
            ($lane:literal) => {{
                let p = i + $lane;
                let mut q = 0.;
                if f64x2_extract_lane::<$lane>(de).abs() > 0.125 {
                    q = f64x2_extract_lane::<$lane>(east);
                    log.record(self.mat, p, p+1, false);
                    out[p+1] = (out[p+1] as f64 - q) as f32;
                }
                if f64x2_extract_lane::<$lane>(ds).abs() > 0.125 {
                    let flow = f64x2_extract_lane::<$lane>(south);
                    log.record(self.mat, p, p+w, true);
                    q += flow;
                    out[p+w] = (out[p+w] as f64 - flow) as f32;
                }
                out[p] = (out[p] as f64 + q) as f32;
            }}
        }
        write_lane!(0);
        write_lane!(1);
    }
}

const WORDS: usize = 36;

/// # Safety
/// The host provides a fully initialized little-endian descriptor and data at the
/// exported heap base. Only non-shared wasm32 memory is accepted by the host.
#[no_mangle]
pub unsafe extern "C" fn flux(base: usize) -> i32 {
    let mem = wasm32::memory_size(0) as u64 * 65536;
    if base != arena_base() || base as u64 + (WORDS * 4) as u64 > mem { return -1; }
    let a = slice::from_raw_parts(base as *const u32, WORDS);
    if a[0] != 0x54464c58 || a[1] != abi_version() || a[2] != WORDS as u32 || a[3] == 0 { return -2; }
    let (w,h) = (a[4] as usize, a[5] as usize);
    if w == 0 || h == 0 || w > 32767 || h > 32767 || w*h > 4194304 || a[6] as usize != w { return -3; }
    let (nx,ny) = (w.div_ceil(16), h.div_ceil(16));
    let (n,c) = (w*h, nx*ny);
    let (l,t,r,b) = (a[7] as usize, a[8] as usize, a[9] as usize, a[10] as usize);
    let stride = a[14] as usize;
    if l > r || r >= w || t > b || b >= h || a[11] as usize != nx || a[12] as usize != ny ||
        !(1..=256).contains(&stride) || a[15] >= a[14] { return -4; }
    let mut cursor = base as u64 + (WORDS*4) as u64;
    for (i,len) in [n, 2*n, 4*n, 4*n, 2*c, 2*c, 2*c, 2*c, 4*stride*stride, 8*n].iter().enumerate() {
        cursor = (cursor + 15) & !15;
        if a[16+2*i] as u64 != cursor || a[17+2*i] as usize != *len { return -5; }
        cursor += *len as u64;
    }
    if cursor != a[13] as u64 || cursor > mem { return -6; }
    macro_rules! read {
        ($index:literal, $ty:ty, $len:expr) => { slice::from_raw_parts(a[16+2*$index] as *const $ty, $len) }
    }
    let field = Field {
        mat: read!(0,u8,n), temp: read!(1,i16,n), frac: read!(2,f32,n), k: read!(8,f32,stride*stride), stride,
    };
    let (x0,y0,x1,y1) = (read!(4,i16,c), read!(5,i16,c), read!(6,i16,c), read!(7,i16,c));
    for z in 0..c {
        if x1[z] == -1 { continue; }
        let (x,y) = (16*(z%nx), 16*(z/nx));
        if x0[z] < 0 || y0[z] < 0 || x1[z] < x0[z] || y1[z] < y0[z] ||
            (x0[z] as usize) < x.max(l) || x1[z] as usize > r.min(x+15) ||
            (y0[z] as usize) < y.max(t) || y1[z] as usize > b.min(y+15) { return -8; }
        // Every seam neighbour is itself an active cell. Validate exactly this footprint
        // before writing any deltas; a sparse island never needs a full-world scan.
        for row in y0[z] as usize..=y1[z] as usize {
            let first = row*w + x0[z] as usize;
            let last = row*w + x1[z] as usize;
            if field.mat[first..=last].iter().any(|&m| m as usize >= stride) { return -7; }
        }
    }
    let mut log = Journal {
        labels: slice::from_raw_parts_mut(a[34] as *mut u32, 2*n),
        metal: a[15] as u8,
        count: 0,
    };
    let out = slice::from_raw_parts_mut(a[22] as *mut f32, n);
    for cy in (t>>4)..=(b>>4) {
        for cx in (l>>4)..=(r>>4) {
            let z = cy*nx + cx;
            if x1[z] < 0 { continue; }
            let (xe,ye) = (x1[z], y1[z]);
            let east = cx < (r>>4) && x0[z+1] == xe+1 && x1[z+1] >= xe+1;
            // Empty Rects only clear x1. Never sample stale y bounds in a dead tile.
            let south = cy < (b>>4) && x1[z+nx] >= 0 && y0[z+nx] == ye+1 && y1[z+nx] >= ye+1;
            for y in y0[z]..=ye {
                let end = xe as usize + usize::from(east && y >= y0[z+1] && y <= y1[z+1]);
                let (sl,sr) = if y < ye { (x0[z],xe) }
                    else if south { (x0[z+nx],x1[z+nx]) } else { (1,0) };
                let mut x = x0[z] as usize;
                while x <= xe as usize {
                    let i = y as usize * w + x;
                    #[cfg(target_feature = "simd128")]
                    if x+1 < end && x >= sl as usize && x+1 <= sr as usize {
                        field.pair(i,w,out,&mut log);
                        x += 2;
                        continue;
                    }
                    field.cell(i,w,x<end,x>=sl as usize && x<=sr as usize,out,&mut log);
                    x += 1;
                }
            }
        }
    }
    log.count as i32
}
