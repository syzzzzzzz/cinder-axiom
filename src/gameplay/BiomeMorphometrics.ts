import type { GridWorld } from '../core/GridWorld';
import { AIR, SOLID, SPARK, phase } from '../core/materials';

type BinaryRows = ReadonlyArray<ArrayLike<number>>;
/** Four-pixel cells preserve the actual thin doors and boards. Remove materials before computing any scores. */
export function binaryBiomeTiles(world: GridWorld): Uint8Array[] {
  const step=4, w=Math.ceil(world.width/step), h=Math.ceil(world.height/step);
  return Array.from({length:h},(_,y)=>{
    const row=new Uint8Array(w);
    for(let x=0;x<w;x++){
      let n=0,solid=0;
      for(let j=y*step;j<Math.min(world.height,(y+1)*step);j++)
        for(let i=x*step;i<Math.min(world.width,(x+1)*step);i++){
          const m=world.mat[j*world.width+i]; n++;
          if(m!==AIR && m!==SPARK && phase[m]===SOLID) solid++;
        }
      row[x]=Number(solid*2>=n);
    }
    return row;
  });
}
function openRuns(mask:Uint8Array,w:number,h:number,stride:number) {
  const len=stride===1?w:h, lines=stride===1?h:w, min=Math.max(3,Math.round(w/96*3));
  let sum=0;
  for(let line=0;line<lines;line++){
    let n=0;
    for(let t=0,i=stride===1?line*w:line;t<=len;t++,i+=stride){
      if(t<len && !mask[i]) n++;
      else {if(n>=min) sum+=n*n; n=0;}
    }
  }
  return sum;
}
function rightAngleEdges(mask:Uint8Array,edges:Uint8Array,w:number,h:number,scale:number) {
  // Architectural right angles are two straight arms, not merely a long wall that happens to be level.
  // Mark both arms of every supported 90-degree vertex, counting overlapping corners only once.
  const marked=new Uint8Array(w*h),arm=Math.max(2,Math.round(scale)), reach=Math.round(3*scale);
  const ray=(i:number,d:number)=>{
    let n=0;
    while(n<reach&&edges[i+d*(n+1)])n++;
    return n;
  };
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x;
    if(!edges[i])continue;
    for(const dx of [-1,1])for(const dy of [-w,w]){
      // A convex solid corner has the two air-side contour pixels diagonally adjacent.
      for(const shift of [0,dy-dx]){
        const base=i+shift;
        if(!edges[base] || (shift && !mask[i+dy])) continue;
        const a=ray(i,dx),b=ray(base,dy);
        if(a<arm||b<arm)continue;
        for(let k=0;k<=a;k++)marked[i+dx*k]=1;
        for(let k=0;k<=b;k++)marked[base+dy*k]=1;
      }
    }
  }
  return marked;
}
/** Gradients over two macro tiles distinguish bevels from isolated pixel corners. */
function outline(mask:Uint8Array,w:number,h:number,scale:number) {
  const edges=new Uint8Array(w*h), stride=w+1, ii=new Uint32Array(stride*(h+1));
  for(let y=0;y<h;y++){
    let row=0;
    for(let x=0;x<w;x++){
      const i=y*w+x;
      row+=mask[i];
      ii[(y+1)*stride+x+1]=row+ii[y*stride+x+1];
      if(x<1||y<1||x+1===w||y+1===h) continue;
      edges[i]=+(!mask[i] && !!(mask[i-1]||mask[i+1]||mask[i-w]||mask[i+w]));
    }
  }
  const box=(x0:number,y0:number,x1:number,y1:number)=>{
    x0=Math.max(0,x0); y0=Math.max(0,y0); x1=Math.min(w,x1); y1=Math.min(h,y1);
    return ii[y1*stride+x1]-ii[y0*stride+x1]-ii[y1*stride+x0]+ii[y0*stride+x0];
  };
  const r=Math.max(2,Math.round(2*scale)), angles=new Float32Array(w*h);
  const rightAngles=rightAngleEdges(mask,edges,w,h,scale);
  let n=0,ortho=0,diag=0,smooth=0,match=0,union=0;
  for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
    const i=x+y*w, a=edges[i], b=edges[y*w+w-1-x];
    // Contour IoU, not whole-image agreement: a thick common outer wall or an empty hall cannot inflate symmetry.
    if(a||b) union++;
    if(a&&b) match++;
    if(!a) continue;
    const dx=box(x+1,y-r,x+r+1,y+r+1)-box(x-r,y-r,x,y+r+1);
    const dy=box(x-r,y+1,x+r+1,y+r+1)-box(x-r,y-r,x+r+1,y);
    const angle=Math.atan2(dy,dx); angles[i]=angle;
    let degrees=Math.abs(angle)*180/Math.PI%90; degrees=Math.min(degrees,90-degrees);
    n++; ortho+=rightAngles[i]; if(degrees>=36) diag++;
  }
  // Continuous turning: two neighbouring contour tangents change slightly, not an abrupt right angle.
  for(let y=r;y<h-r;y++) for(let x=r;x<w-r;x++){
    const i=y*w+x;if(!edges[i])continue;
    let samples=0,turn=0;
    for(let j=-r;j<=r;j++)for(let k=-r;k<=r;k++) {
      if(Math.abs(k)+Math.abs(j)<r || k*k+j*j>r*r) continue;
      const q=i+j*w+k;if(!edges[q])continue;
      const diff=Math.acos(Math.min(1,Math.abs(Math.cos(angles[q]-angles[i]))))*180/Math.PI;
      turn+=diff;samples++;
    }
    if(samples && turn/samples>=4 && turn/samples<=33) smooth++;
  }
  return {orthogonalRatio:ortho/Math.max(1,n),diagonal45Ratio:diag/Math.max(1,n),
    organicSmoothRatio:smooth/Math.max(1,n),bilateralSymmetry:match/Math.max(1,union)};
}
function cavities(mask:Uint8Array,w:number,h:number,scale:number) {
  const n=w*h, tag=new Int32Array(n), q=new Int32Array(n);
  let id=0,largest=0,main=0;
  const candidates=new Set<number>();
  for(let i=0;i<n;i++){
    if(mask[i]||tag[i])continue;
    let size=1,head=0,minX=w,maxX=0,minY=h,maxY=0;
    q[0]=i;tag[i]=++id;
    while(head<size){
      const p=q[head++],x=p%w,y=Math.floor(p/w);
      minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);
      for(let k=0;k<4;k++){
        if((k===0&&x===0)||(k===1&&x+1===w))continue;
        const j=p+(k===0?-1:k===1?1:k===2?-w:w);
        if(j<0||j>=n||mask[j]||tag[j])continue;
        tag[j]=id;q[size++]=j;
      }
    }
    if(size>largest){largest=size;main=id;}
    if(minX>0&&maxX<w-1&&minY>0&&maxY<h-1&&size>=8*scale*scale && size<=192*scale*scale &&
       maxX-minX>=2*scale && maxY-minY>=2*scale) candidates.add(id);
  }
  // An excavatable vault is not automatically a vent: find a thin membrane bordering the main air network.
  const ventilated=new Set<number>(),thin=Math.max(1,Math.round(scale/4));
  for(let i=0;i<n;i++){
    const c=tag[i];if(!candidates.has(c)||ventilated.has(c))continue;
    for(const d of [-1,1,-w,w]){
      if(tag[i+d] || !mask[i+d])continue;
      for(let t=2;t<=thin+1;t++){
        const j=i+t*d;if(j<0||j>=n || (Math.abs(d)===1&&Math.floor(i/w)!==Math.floor(j/w)))break;
        if(tag[j]===main){ventilated.add(c);break;}
        if(!mask[j])break;
      }
    }
  }
  return {maxCavityTiles:largest/(scale*scale),sealedVentChambers:ventilated.size};
}
// A large connected route can meander through many rooms. Measure the actual unobstructed
// rectangle separately via the largest histogram rectangle on each row.
function unobstructedRect(mask:Uint8Array,w:number,h:number,scale:number) {
  const heights=new Uint16Array(w),columns=new Int32Array(w);
  let best=0;
  for(let y=0;y<h;y++) {
    let count=0;
    for(let x=0;x<=w;x++) {
      const level=x<w?(heights[x]=mask[y*w+x]?0:heights[x]+1):0;
      while(count>0 && heights[columns[count-1]]>level) {
        const k=columns[--count],left=count?columns[count-1]+1:0;
        best=Math.max(best,heights[k]*(x-left));
      }
      if(x<w)columns[count++]=x;
    }
  }
  return {maxUnobstructedRectTiles:best/(scale*scale)};
}
/** Accept either a 100×60 binary macro grid or its higher-resolution occupancy raster. No biome ID or colors. */
export function computeBiomeMorphometrics(grid:BinaryRows) {
  const width=grid[0]?.length??0, height=grid.length;
  if(!width||!height||grid.some(row=>row.length!==width)) throw new RangeError('Invalid binary map');
  const scale=width/100, px=Math.round(2*scale), py=Math.round(3*height/60);
  const w=width-2*px, h=height-2*py, mask=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=grid[y+py][x+px];
    if(v!==0&&v!==1)throw new RangeError('Expected a binary solid mask; rasterize materials first');
    mask[y*w+x]=v;
  }
  return {horizVertRatio:openRuns(mask,w,h,1)/Math.max(1,openRuns(mask,w,h,w)),...outline(mask,w,h,scale),
    ...cavities(mask,w,h,scale),...unobstructedRect(mask,w,h,scale)};
}
