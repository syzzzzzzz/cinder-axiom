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
