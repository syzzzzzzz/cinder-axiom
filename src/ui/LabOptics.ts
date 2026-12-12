import type { GridWorld } from '../core/GridWorld';
import { AIR, CRYSTAL, ICE, STONE } from '../core/materials';

/** Independent receiver in the upper gallery; its green light comes only from the transport solver. */
export function dressLabOptics(w: GridWorld) {
  const cx = Math.floor(w.width*.35), cy = Math.floor(w.height*.5);
  for (let y = cy-26; y <= cy+26; y++) for (let x = cx-12; x <= cx+12; x++) {
    if (w.mat[y*w.width+x] === CRYSTAL) w.set(x,y,ICE);
  }
  // Scaled L: the source in the lower limb cannot see the end of the upper limb.
  const x0 = Math.floor(w.width*.62), y0 = Math.floor(w.height*.13);
  for (let yy = 0; yy < 64; yy++) for (let xx = 0; xx < 64; xx++) {
    const x = x0+xx, y = y0+yy, i = y*w.width+x;
    const open = xx>=6 && yy>=6 && ((yy<58 && xx<28) || (xx<58 && yy<28));
    if (!open) {
      w.set(x,y,STONE);
      const joint = yy%8===0 || (xx+(yy>>3)*7)%16===0, g=joint?98:184;
      w.colorRGBA[i]=(0xff000000|0x38<<16|g<<8|0x25)>>>0;
    } else {
      w.set(x,y,AIR);
      w.bgColorRGBA[i]=0xff17191a;
      if (yy>=44 && yy<54 && xx>=10 && xx<24) w.lightMetaRGBA[i]=0x00efece9;
    }
  }
}
