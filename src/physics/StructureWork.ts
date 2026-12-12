import * as M from '../core/materials';

const materials = new Uint8Array(M.MATERIAL_COUNT);
for (const property of M.properties) materials[property.id] = Number(property.loadBearing);
export function isStructuralMaterial(m: number) { return materials[m] === 1; }

/** Sparse queue indexed by 64px tile and bit within the tile. Each cut frontier pixel occurs at most once. */
export class StructureWork {
  private readonly cols: number;
  private readonly words: Uint32Array;
  private readonly listed: Uint8Array;
  private readonly tiles: Int32Array;
  private head = 0;
  private n = 0;
  count = 0;
  constructor(private width: number, height: number) {
    this.cols = Math.ceil(width / 64);
    const size = this.cols * Math.ceil(height / 64);
    this.words = new Uint32Array(size * 128);
    this.listed = new Uint8Array(size);
    this.tiles = new Int32Array(size);
  }
  clear() {
    this.words.fill(0); this.listed.fill(0);
    this.head = this.n = this.count = 0;
  }
  add(x: number, y: number) {
    const tile = (x >> 6) + (y >> 6) * this.cols;
    const word = tile * 128 + (y & 63) * 2 + ((x & 63) >> 5);
    const mask = 1 << (x & 31);
    if (this.words[word] & mask) return;
    this.words[word] |= mask; this.count++;
    if (this.listed[tile]) return;
    this.listed[tile] = 1;
    this.tiles[(this.head + this.n++) % this.tiles.length] = tile;
  }
  remove(x: number, y: number) {
    const tile = (x >> 6) + (y >> 6) * this.cols;
    const word = tile * 128 + (y & 63) * 2 + ((x & 63) >> 5), mask = 1 << (x & 31);
    if (this.words[word] & mask) { this.words[word] &= ~mask; this.count--; }
  }
  take() {
    while (this.n) {
      const tile = this.tiles[this.head], base = tile * 128;
      for (let w = 0; w < 128; w++) {
        const bits = this.words[base+w];
        if (!bits) continue;
        const bit = 31 - Math.clz32(bits & -bits);
        this.words[base+w] &= ~(1 << bit); this.count--;
        const x = (tile % this.cols) * 64 + (w & 1) * 32 + bit;
        const y = ((tile / this.cols) | 0) * 64 + (w >> 1);
        return y * this.width + x;
      }
      this.head = (this.head + 1) % this.tiles.length; this.n--; this.listed[tile] = 0;
    }
    return -1;
  }
}
