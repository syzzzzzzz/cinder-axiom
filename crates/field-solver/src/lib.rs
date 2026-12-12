//! Shared IEEE-754 f64 red-black solver. Cell/face units are defined by each caller.
use std::cell::RefCell;

thread_local! {
    static ARENA: RefCell<Box<[f64]>> = RefCell::new(Box::new([]));
}

#[no_mangle]
pub extern "C" fn field_abi() -> u32 { 1 }

#[no_mangle]
pub extern "C" fn allocate_field(cell_count: usize) -> usize {
    if !(1..=4_194_304).contains(&cell_count) { return 0; }
    ARENA.with_borrow_mut(|arena| {
        if arena.is_empty() { *arena = vec![0.0; 5 * cell_count].into_boxed_slice(); }
        if arena.len() != 5 * cell_count { return 0; }
        arena.as_mut_ptr() as usize
    })
}

struct Grid<'a> {
    width: usize,
    height: usize,
    kx: &'a [f64],
    ky: &'a [f64],
    rhs: &'a [f64],
    status: &'a [f64],
}

impl Grid<'_> {
    fn stencil(&self, x: usize, y: usize, v: &[f64]) -> (f64, f64) {
        let i = y * self.width + x;
        let mut total = 0.0;
        let mut value = 0.0;
        if x != 0 && self.status[i - 1] != 0.0 {
            total += self.kx[i - 1]; value += self.kx[i - 1] * v[i - 1];
        }
        if x + 1 != self.width && self.status[i + 1] != 0.0 {
            total += self.kx[i]; value += self.kx[i] * v[i + 1];
        }
        if y != 0 && self.status[i - self.width] != 0.0 {
            total += self.ky[i - self.width]; value += self.ky[i - self.width] * v[i - self.width];
        }
        if y + 1 != self.height && self.status[i + self.width] != 0.0 {
            total += self.ky[i]; value += self.ky[i] * v[i + self.width];
        }
        (total, value)
    }

    fn solve(&self, v: &mut [f64], sweeps: u32, omega: f64) -> f64 {
        if !self.status.iter().any(|&s| s == 1.0) { return 0.0; }
        for _ in 0..sweeps {
            for color in 0..2 {
                for y in 0..self.height {
                    for x in (((y + color) & 1)..self.width).step_by(2) {
                        let i = y * self.width + x;
                        if self.status[i] != 1.0 { continue; }
                        let (k, weighted) = self.stencil(x, y, v);
                        if k > 0.0 { v[i] += omega * ((weighted - self.rhs[i]) / k - v[i]); }
                    }
                }
            }
        }
        let mut residual: f64 = 0.0;
        for y in 0..self.height {
            for x in 0..self.width {
                let i = y * self.width + x;
                if self.status[i] == 1.0 {
                    let (k, weighted) = self.stencil(x, y, v);
                    residual = residual.max((weighted - k * v[i] - self.rhs[i]).abs());
                }
            }
        }
        residual
    }
}

#[no_mangle]
pub extern "C" fn solve_field(width: usize, height: usize, sweeps: u32, omega: f64) -> f64 {
    let Some(n) = width.checked_mul(height) else { return f64::NAN; };
    if n == 0 || n > 4_194_304 || sweeps > 512 || !(0.0 < omega && omega < 2.0) { return f64::NAN; }
    ARENA.with_borrow_mut(|a| {
        if a.len() != 5 * n { return f64::NAN; }
        let (v, a) = a.split_at_mut(n);
        let (kx, a) = a.split_at(n);
        let (ky, a) = a.split_at(n);
        let (rhs, status) = a.split_at(n);
        Grid { width, height, kx, ky, rhs, status }.solve(v, sweeps, omega)
    })
}
