import type { TowerRect } from './TowerGen';
export function drawDungeonExit(c: CanvasRenderingContext2D,e: TowerRect,floor: number,t: number) {
    const x = Math.floor(e.x + e.width * 0.5),
      y = Math.floor(e.y + e.height * 0.5),
      d = t >> 2;
    if (floor === 4) {
      c.fillStyle = '#a66621';
      c.fillRect(x - 6, y + 5, 13, 2);
      c.fillStyle = '#e6a64d';
      c.beginPath();
      c.moveTo(x, y - 8);
      c.lineTo(x + 6, y);
      c.lineTo(x, y + 7);
      c.lineTo(x - 6, y);
      c.closePath();
      c.fill();
      c.fillStyle = '#fff1ac';
      c.fillRect(x - 1, y - 4, 3, 8);
      c.fillRect(x - 3, y - 1, 7, 2);
    } else {
      c.fillStyle = '#49317f';
      c.fillRect(x - 6, y - 5, 13, 12);
      c.fillRect(x - 4, y - 9, 9, 20);
      c.fillStyle = '#a57aff';
      c.fillRect(x - 5, y - 4, 11, 9);
      c.fillRect(x - 3, y - 8, 7, 17);
      c.fillStyle = d % 2 ? '#311e6c' : '#442686';
      c.fillRect(x - 3, y - 4, 7, 9);
      c.fillRect(x - 2, y - 6, 5, 13);
      c.fillStyle = '#d8bcff';
      c.fillRect(x - 3 + (d % 7), y - 3 + ((d >> 1) % 6), 1, 1);
      c.fillRect(x + 1, y - 2, 1, 3);
    }
}

export function drawChests(c: CanvasRenderingContext2D, items: {x:number;y:number}[] | undefined,
  openedIds: Set<number>, except?: number, exceptToo?: number) {
    items?.forEach((ch, i) => {
      if (i === except || i === exceptToo) return;
      const opened = openedIds.has(i),
        x = ch.x | 0,
        y = ch.y | 0;
      c.fillStyle = opened ? '#64474b' : '#cf9b4f';
      c.fillRect(x - 5, y - 3, 11, 7);
      c.fillStyle = opened ? '#3d2b37' : '#ffdc7c';
      c.fillRect(x - 5, y - 3, 11, 2);
      c.fillRect(x, y - 1, 2, 3);
    });
}

export function overFloorExit(p:{x:number;y:number;width:number;height:number;dead:boolean},
  primary:TowerRect,alternate?:TowerRect){
  if(p.dead)return false;
  return [primary,...(alternate?[alternate]:[])].some(e=>p.x<e.x+e.width&&p.x+p.width>e.x&&
    p.y<e.y+e.height&&p.y+p.height>e.y);
}
export function drawFloorExits(c:CanvasRenderingContext2D,e:TowerRect,floor:number,t:number,alternate?:TowerRect){
  drawDungeonExit(c,e,floor,t);
  if(alternate){
    drawDungeonExit(c,alternate,floor,t);
    // The branch exit has a distinct brass rim; no outside visual asset or false collision mode.
    c.fillStyle='#8c7643';c.fillRect(alternate.x-2,alternate.y-1,2,alternate.height+2);
    c.fillRect(alternate.x+alternate.width,alternate.y-1,2,alternate.height+2);
  }
}
