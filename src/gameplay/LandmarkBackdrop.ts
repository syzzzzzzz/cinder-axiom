import type { GridWorld } from '../core/GridWorld';
import type { PlacedLandmark } from './Landmarks';
import { brushes, ink } from './DungeonBackdrop';

/** Noncolliding architectural depth; the walkable volume and retained fluid are always foreground pixels. */
export function paintLandmarkBackdrop(w: GridWorld, site: PlacedLandmark) {
  const { x, y, id, height } = site, { rect, line } = brushes(w);
  const copper = ink([93,69,60]), rust = ink([61,47,49]), pale = ink([62,88,106]);
  if (id === 'ANCIENT_AQUEDUCT') {
    const rib = ink([58,76,84]), shadow = ink([32,49,63]);
    for (let j = 0; j < 5; j++) {
      const left = x+64+j*128;
      for (let k = 0; k < 128; k++) {
        const t = (k-63.5)/64, top = y+234-Math.round(71*Math.sqrt(1-t*t));
        rect(left+k,top,1,10,shadow); rect(left+k,top,1,3,rib);
      }
      rect(left,y+224,6,45,rib); rect(left+6,y+224,5,45,shadow);
    }
  } else if (id === 'DISTILLATION_TOWER') {
    for (const sign of [-1,1]) {
      const center = x+384, main = center+sign*145;
      rect(main-3,y+32,7,height-80,rust); rect(main-2,y+32,2,height-80,copper);
      for (let j = 0; j < 3; j++) {
        const yy=y+110+j*156, end=main+sign*55;
        rect(Math.min(main,end),yy,56,5,copper); rect(end-2,yy,5,36,rust);
        for (let k=0;k<4;k++) rect(main-5,yy+30+k*28,11,3,copper);
      }
    }
  } else if (id === 'CRYO_VAULT') {
    for (let k=0;k<7;k++) {
      const xx=x+72+k*98;
      line(xx,y+164,xx+45,y+230,pale); line(xx+45,y+230,xx+91,y+164,pale);
      rect(xx+43,y+213,4,28,ink([63,81,108]));
    }
  } else {
    for (let j=0;j<5;j++) {
      const cx=x+104+j*142, bottom=y+224;
      for (const sign of [-1,1]) {
        line(cx,bottom-175,cx+38*sign,bottom-110,pale);
        line(cx+38*sign,bottom-110,cx+43*sign,bottom-4,ink([69,56,94]));
        line(cx,bottom-139,cx+26*sign,bottom-99,ink([74,65,105]));
      }
      rect(cx-1,bottom-129,3,105,ink([62,61,94]));
    }
  }
}
