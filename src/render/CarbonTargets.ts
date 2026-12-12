/** Visible receiver indices taken from the same world scan that uploads the lighting inputs.
 * A blank map allocates no index buffer; large plates are served round-robin. */
export class CarbonTargets {
  pixels: Uint32Array | null = null;
  count = 0;
  cursor = 0;
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  begin(x: number, y: number, width: number, height: number) {
    this.count = 0;
    this.x = x; this.y = y;
    this.width = width; this.height = height;
  }
  add(local: number) {
    if (!this.pixels || this.pixels.length < this.width * this.height) {
      this.pixels = new Uint32Array(this.width * this.height);
    }
    this.pixels[this.count++] = local;
  }
}
