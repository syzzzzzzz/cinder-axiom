const test=require('node:test'),a=require('node:assert/strict');
const {Camera2D}=require('../.test-build/render/Camera2D');
const {TacticalMap}=require('../.test-build/ui/TacticalMap');
test('camera dead zone, integer motion and bounds in both tower and laboratory',()=>{
 const c=new Camera2D(),world={width:1600,height:960};c.snap(world,800,480);
 a.deepEqual([c.x,c.y],[560,345]);c.follow(world,825,494);a.deepEqual([c.x,c.y],[560,345]);
 c.follow(world,1550.3,939.8);a.deepEqual([c.x,c.y],[1120,690]);
 c.snap({width:480,height:270},371,240);a.deepEqual([c.x,c.y],[0,0]);
});
test('tactical map fog persists after leaving a room and clears on floor change',()=>{
 const seen=[];const fake=()=>({width:160,height:96,getContext(){const ctx={fillRect(...r){seen.push([this.fillStyle,...r]);},setLineDash(){},clip(){},beginPath(){},rect(){},save(){},restore(){},strokeRect(){},moveTo(){},lineTo(){},stroke(){},drawImage(){}};return ctx;},ownerDocument:{createElement:()=>fake()}});
 const t=new TacticalMap(fake()),layout={rooms:[],pools:[],weakPoints:[],chests:[{x:1440,y:800}],exit:{x:1510,y:900}};
 t.reset(layout,1600,960);t.draw({x:0,y:0},30,60);
 a.equal(t.isExplored(5,5),true);a.equal(t.isExplored(1500,900),false);
 a.ok(!seen.some(c=>c[0]==='#a4ffcc'||c[0]==='#edd38a'));
 t.draw({x:1120,y:690},1500,900);a.equal(t.isExplored(5,5),true);a.equal(t.isExplored(1510,900),true);
 a.ok(seen.some(c=>c[0]==='#a4ffcc'));a.ok(seen.some(c=>c[0]==='#edd38a'));
 t.reset(layout,1600,960);a.equal(t.isExplored(1510,900),false);
});

test('live map raster reveals real walls/corridors and refreshes broken terrain without revealing fog',()=>{
 const {AIR,STONE}=require('../.test-build/core/materials');
 const rasters=[], goals=[], stamps=[];
 const fake=()=>({
   width:16,height:16,
   getContext(){return {
     fillRect(...area){stamps.push([this.fillStyle,...area]);},drawImage(){},
     setLineDash(){},clip(){},beginPath(){},rect(){},save(){},restore(){},strokeRect(){},moveTo(){},lineTo(){},
     stroke(){goals.push(this.strokeStyle);},
     createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
     putImageData(image){rasters.push(new Uint8ClampedArray(image.data));},
   };},
   ownerDocument:{createElement:()=>fake()},
 });
 const map=new TacticalMap(fake());
 const w=64, mat=new Uint8Array(w*w).fill(STONE);
 for(let y=0;y<17;y++) for(let x=0;x<17;x++) mat[y*w+x]=AIR;
 map.reset({rooms:[],pools:[],weakPoints:[],exit:{x:57,y:50},vault:{target:{x:35,y:30}}},w,w,{mat});
 map.draw({x:0,y:0,width:20,height:20},8,8);
 const px=(x,y)=>[...rasters.at(-1).slice((y*16+x)*4,(y*16+x)*4+4)];
 a.deepEqual(px(1,1),[160,183,190,255]); // passable
 a.deepEqual(px(6,6),[39,47,64,255]); // solid including its edge
 a.deepEqual(px(13,13),[12,17,29,255]); // unknown: no material information
 a.ok(goals.includes('#a4ffcc')&&goals.includes('#ffb873')); // bearings only
 a.ok(!stamps.some(r=>r[0]==='#a4ffcc'||r[0]==='#ffb873'));
 for(let y=24;y<28;y++) for(let x=24;x<28;x++) mat[y*w+x]=AIR;
 for(let i=0;i<5;i++) map.draw({x:0,y:0,width:20,height:20},8,8);
 a.deepEqual(px(6,6),[160,183,190,255]); // runtime destruction appears
 a.deepEqual(px(13,13),[12,17,29,255]);
});

test('sealed side chamber stays unknown even in the camera until the player actually enters',()=>{
 const seen=[];const fake=()=>({width:160,height:96,getContext(){return {fillRect(...r){seen.push([this.fillStyle,...r]);},
   setLineDash(){},clip(){},beginPath(){},rect(){},save(){},restore(){},strokeRect(){},moveTo(){},lineTo(){},
   stroke(){},drawImage(){}};},
   ownerDocument:{createElement:()=>fake()}});
 const t=new TacticalMap(fake()),layout={rooms:[],pools:[],weakPoints:[],exit:{x:1500,y:900},
   chests:[{x:170,y:100}],grammar:{secretRoom:{x:128,y:72,width:96,height:72}}};
 t.reset(layout,1600,960);t.draw({x:0,y:0,width:480,height:270},30,60);
 a.equal(t.isExplored(170,100),false);a.ok(!seen.some(c=>c[0]==='#edd38a'));
 t.draw({x:0,y:0,width:480,height:270},160,100);a.equal(t.isExplored(170,100),true);
 a.ok(seen.some(c=>c[0]==='#edd38a'));
 t.draw({x:600,y:400,width:480,height:270},680,480);a.equal(t.isExplored(170,100),true);
});
