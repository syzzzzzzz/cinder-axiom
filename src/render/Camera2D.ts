import { W, H } from '../core/materials';
import { checkDimensions } from '../core/GridDimensions';
type Size = { width: number; height: number };
/** Integer sample origins keep pixels and collision overlays registered. */
export class Camera2D {
  x = 0;
  y = 0;
  width = W;
  height = H;
  private surface?: Pick<HTMLElement, 'getBoundingClientRect'>;
  setViewport(width: number, height: number) {
    checkDimensions(width, height);
    this.width = width;
    this.height = height;
  }
  bindSurface(surface: Pick<HTMLElement, 'getBoundingClientRect'>) {
    this.surface = surface;
  }
  /** Convert CSS client coordinates through the displayed viewport to integer top-left-origin world pixels. */
  screenToWorld(
    clientX: number,
    clientY: number,
    rect = this.surface?.getBoundingClientRect() as
      | Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
      | undefined,
    originX = this.x,
    originY = this.y,
  ) {
    if (
      !rect ||
      !(rect.width > 0 && rect.height > 0) ||
      !Number.isFinite(clientX) ||
      !Number.isFinite(clientY)
    )
      throw new RangeError('Invalid camera surface');
    return {
      x:
        Math.floor(originX) +
        Math.max(
          0,
          Math.min(this.width - 1, Math.floor(((clientX - rect.left) * this.width) / rect.width)),
        ),
      y:
        Math.floor(originY) +
        Math.max(
          0,
          Math.min(this.height - 1, Math.floor(((clientY - rect.top) * this.height) / rect.height)),
        ),
    };
  }
  snap(world: Size, px: number, py: number) {
    this.x = Math.max(
      0,
      Math.min(Math.max(0, world.width - this.width), Math.round(px - this.width / 2)),
    );
    this.y = Math.max(
      0,
      Math.min(Math.max(0, world.height - this.height), Math.round(py - this.height / 2)),
    );
  }
  follow(world: Size, px: number, py: number) {
    // Camera dead zone, with no delayed motion after a teleport.
    const cx = this.x + this.width / 2,
      cy = this.y + this.height / 2;
    this.snap(
      world,
      cx + Math.sign(px - cx) * Math.max(0, Math.abs(px - cx) - 36),
      cy + Math.sign(py - cy) * Math.max(0, Math.abs(py - cy) - 22),
    );
  }
}
