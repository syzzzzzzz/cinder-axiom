const test=require('node:test'),a=require('node:assert/strict');
const {GridWorld}=require('../.test-build/core/GridWorld'),{DirtyChunkManager}=require('../.test-build/core/DirtyChunkManager');
const {Camera2D}=require('../.test-build/render/Camera2D'),{CanvasRenderer}=require('../.test-build/render/CanvasRenderer'),{LightField}=require('../.test-build/render/LightField');
test('resize replaces all SoA planes and chunk sets atomically',()=>{
 const w=new GridWorld(17,19),d=new DirtyChunkManager(17,19);
 for(let i=0;i<10;i++){
  const width=i%2?426:480,height=i%2?240:270,keys=['mat','flags','burn','charge','life','temp','colorRGBA','lightMetaRGBA','bgColorRGBA'],old=keys.map(k=>w[k]);
  w.mat[0]=5;d.touch(2,2);d.paint(3,3);w.resize(width,height);d.resize(width,height);
  keys.forEach((k,j)=>{a.notEqual(w[k],old[j]);a.equal(w[k].length,width*height)});
  a.equal(w.mat[0],0);a.equal(d.curr.count+d.next.count,0);a.equal(d.curr.cx,Math.ceil(width/16));
 }
 const mat=w.mat,rect=d.curr;for(const bad of [0,-1,1.5,Infinity,65536]){a.throws(()=>w.resize(bad,128));a.throws(()=>d.resize(bad,128))}
 a.equal(w.mat,mat);a.equal(d.curr,rect);
});
test('right-bottom camera, light planes and canvas agree across mode switches and shake',()=>{
 const w=new GridWorld(1600,960),f=new LightField(w,{count:0}),cam=new Camera2D();
 const draws=[],ctx={fillRect(){},createImageData(width,height){return {width,height,data:new Uint8ClampedArray(width*height*4)}},putImageData(img){draws.push(img)}};
 const c=new CanvasRenderer(ctx,w.mat,w.flags);c.setWorld(w);
 w.bgColorRGBA[w.size-1]=0xff392817;
 for(const [width,height] of [[426,240],[480,270],[426,240]]){
  cam.setViewport(width,height);cam.snap(w,1599,959);c.resize(width,height);f.resize(width,height);f.refresh(cam.x,cam.y);c.draw(cam.x,cam.y);
  const img=draws.at(-1);a.deepEqual([img.width,img.height],[width,height]);a.equal(f.meta.length,width*height*4);a.deepEqual([...f.albedo.slice(-4)],[...img.data.slice(-4)]);a.deepEqual([...f.albedo.slice(-4)],[23,40,57,255]);
  f.point(1600,959,255,70,33,75);a.equal(f.pointCount,0);f.point(1599,959,255,70,33,75);a.equal(f.pointCount,1);
  const rect={left:8,top:20,width:width*2,height:height*2};
  a.deepEqual(cam.screenToWorld(rect.left+rect.width-1,rect.top+rect.height-1,rect),{x:1599,y:959});
  a.deepEqual(cam.screenToWorld(10,22,rect,cam.x-2,cam.y-3),{x:cam.x-1,y:cam.y-2});
 }
});
