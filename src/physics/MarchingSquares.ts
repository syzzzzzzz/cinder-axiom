// Samples are occupied pixel centres. Ambiguous diagonal saddles keep 4-connected components separate.
// Edge coordinates are doubled integers; exact shared keys avoid floating-point contour seams.
const table: readonly number[][] = [
  [], [3,0], [0,1], [3,1], [1,2], [3,0,1,2], [0,2], [3,2],
  [2,3], [2,0], [0,1,2,3], [2,1], [1,3], [1,0], [0,3], [],
];
const ex = [2,3,2,1], ey = [1,2,3,2];
export interface Contour { x: Float32Array; y: Float32Array }

export function marchingSquares(cells: Set<number>, width: number, cx: number, cy: number): Contour[] {
  const stride = width + 2, dual = stride*2+4;
  const squares = new Set<number>(), graph = new Map<number,number[]>();
  function occupied(x:number,y:number) {
    return x>=0 && x<width && y>=0 && cells.has(y*width+x) ? 1 : 0;
  }
  function link(a:number,b:number) {
    const list = graph.get(a);
    if(list) list.push(b); else graph.set(a,[b]);
  }
  for(const cell of cells) {
    const x=cell%width, y=Math.floor(cell/width);
    for(let j=0;j<=1;j++) for(let i=0;i<=1;i++) squares.add((y+j)*stride+x+i);
  }
  for(const key of squares) {
    const x=key%stride-1, y=Math.floor(key/stride)-1;
    const mask=occupied(x,y) | occupied(x+1,y)<<1 | occupied(x+1,y+1)<<2 | occupied(x,y+1)<<3;
    const pairs=table[mask];
    for(let i=0;i<pairs.length;i+=2) {
      const a=pairs[i], b=pairs[i+1];
      const u=(2*y+ey[a]+4)*dual+2*x+ex[a]+4, v=(2*y+ey[b]+4)*dual+2*x+ex[b]+4;
      link(u,v); link(v,u);
    }
  }
  const contours:Contour[]=[];
  for(const start of graph.keys()) {
    if(!graph.get(start)?.length) continue;
    const loop:number[]=[];
    let u=start;
    do {
      loop.push(u);
      const next=graph.get(u)!.pop();
      if(next===undefined) break;
      const back=graph.get(next)!;
      back.splice(back.indexOf(u),1);
      u=next;
    } while(u!==start);
    const xs:number[]=[],ys:number[]=[];
    for(let i=0;i<loop.length;i++) {
      const p=loop[(i+loop.length-1)%loop.length], q=loop[i], r=loop[(i+1)%loop.length];
      // Simplify exactly collinear edges; sharp corners, concavities and holes are retained.
      if((q%dual-p%dual)*(Math.floor(r/dual)-Math.floor(q/dual)) ===
        (r%dual-q%dual)*(Math.floor(q/dual)-Math.floor(p/dual))) continue;
      xs.push((q%dual-4)*0.5-cx); ys.push((Math.floor(q/dual)-4)*0.5-cy);
    }
    if(xs.length>=3) contours.push({x:Float32Array.from(xs),y:Float32Array.from(ys)});
  }
  return contours;
}
