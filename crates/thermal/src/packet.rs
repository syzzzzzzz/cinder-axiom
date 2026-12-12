//! Sequential CA packet transfer. Only movable lanes are exchanged; light background and thermal work stay put.
use core::{arch::wasm32, ptr, slice};

/// # Safety
/// The dedicated local memory must contain the published solver descriptor and fixed packet extent.
#[no_mangle]
pub unsafe extern "C" fn swap_packet(base: usize, a: usize, b: usize) -> i32 {
    let bytes = wasm32::memory_size(0) as u64 * 65536;
    if base != crate::arena_base() || base as u64 + 144 > bytes { return -1; }
    let d = slice::from_raw_parts(base as *const u32, 36);
    let (w,h) = (d[4] as usize,d[5] as usize);
    if w == 0 || h == 0 || w > 32767 || h > 32767 || w > 4194304/h ||
        d[0] != 0x54464c58 || d[1] != crate::abi_version() || d[2] != 36 { return -2; }
    let n = w*h;
    if a >= n || b >= n { return -3; }
    let mut end = base as u64 + 144;
    for (k, len) in [n, 2*n, 4*n].iter().enumerate() {
        end = (end + 15) & !15;
        if d[16 + 2*k] as u64 != end || d[17 + 2*k] as usize != *len { return -4; }
        end += *len as u64;
    }
    let extra = (d[13] as u64 + 15) & !15;
    let packet = extra + (12*n + 40 + 4*h) as u64;
    let burn = (packet + (5*n) as u64 + 1) & !1;
    let color = (burn + (2*n) as u64 + 3) & !3;
    if extra < end || color + (12*n) as u64 > bytes { return -5; }
    macro_rules! swap {
        ($pos:expr, $t:ty) => {{
            let p = $pos as *mut $t;
            ptr::swap(p.add(a),p.add(b));
        }}
    }
    swap!(d[16],u8);
    swap!(d[18],i16);
    swap!(d[20],f32);
    swap!(extra,f32);
    for k in 0..5 { swap!(packet + (n*k) as u64,u8); }
    swap!(burn,u16);
    for k in 0..3 { swap!(color + (4*n*k) as u64,u32); }
    1
}
