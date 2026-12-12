const test = require('node:test');
const assert = require('node:assert/strict');
const { TouchState, interaction, pinchView } = require('../.test-build/input/TouchState');
const { TouchLayoutStore, TOUCH_LAYOUT_KEY } = require('../.test-build/input/TouchLayout');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { Player, registerOneWayPlatforms } = require('../.test-build/gameplay/Player');

test('three physical pointers retain movement, thrust and independent 360-degree casting', () => {
  const s = new TouchState();
  assert.ok(s.start('stick', 11, 100, 100));
  assert.ok(s.start('jump', 12, 700, 290));
  assert.ok(s.start('cast', 13, 740, 250));
  assert.equal(s.start('cast', 14, 0, 0), false);
  s.move(11, 122, 100, 43, .15);
  assert.ok(s.axis > .2 && s.axis < .65);
  s.move(13, 720, 230, 43, .15);
  assert.equal(s.angle, -3 * Math.PI / 4);
  assert.ok(s.aimed);
  s.end(12);
  assert.equal(s.role(11), 'stick');
  assert.equal(s.role(13), 'cast');
  s.move(11, 103, 150, 43, .15);
  assert.ok(s.down); assert.equal(s.axis, 0);
  s.end(11); assert.ok(!s.down); assert.equal(s.role(13), 'cast');
  s.clear(); assert.equal(s.fingers.size, 0);
});
test('interaction only appears within a valid playing affordance', () => {
  for (const feature of ['plaque','exit','chest','gear','contract']) {
    const args=[feature==='plaque',feature==='exit',feature==='chest'?0:-1,feature==='contract',feature==='gear'];
    assert.equal(interaction(true,...args),true);
    assert.equal(interaction(false,...args),false);
  }
  assert.equal(interaction(true,false,false,-1,false,false),false);
});
test('two-finger lens preserves the world anchor, supports pan and stays within the real world', () => {
  const start={x:0,y:0,width:480,height:270};
  const zoom=pinchView(start,200,100,.5,.5,2,480,270);
  assert.equal(zoom.width,240); assert.equal(zoom.height,135);
  assert.equal(zoom.x+zoom.width/2,200); assert.ok(Math.abs(zoom.y+zoom.height/2-100)<=.5);
  const pan=pinchView(zoom,200,100,.4,.4,1,480,270);
  assert.ok(pan.x>zoom.x && pan.y>zoom.y);
  assert.deepEqual(pinchView(zoom,200,100,0,0,.1,480,270),start);
});
test('custom touch layouts survive reload and reset without touching unrelated settings', () => {
  const values=new Map();
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const a=new TouchLayoutStore(storage);
  a.update({floating:false,assist:false,positions:{cast:{x:75,y:54}},scale:1.2});
  assert.ok(values.has(TOUCH_LAYOUT_KEY));
  const b=new TouchLayoutStore(storage);
  assert.deepEqual(b.get(),a.get()); b.reset(); assert.ok(b.get().floating);
});
test('downward stick passes only authored one-way wood; structural wood below still catches player', () => {
  const s=new SimulationEngine(96,96), p=new Player();
  for(const [y,m] of [[40,M.WOOD],[60,M.WOOD]]) for(let x=10;x<50;x++) s.world.set(x,y,m);
  registerOneWayPlatforms(s.world,[{x:10,y:40,width:40,height:1}]);
  p.reset(20,28);
  const idle={left:false,right:false,thrust:false};
  p.step(s,idle); assert.equal(p.y,28);
  for(let n=0;n<60;n++) p.step(s,{...idle,dive:true});
  assert.ok(Math.abs(p.y-48)<.6);
});
test('the real MINES spawn can launch and move from tick one, not embedded five pixels into its slab', () => {
  const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
  const {pixelAABBBlocked}=require('../.test-build/gameplay/Player');
  const sim=new SimulationEngine(), p=new Player();
  const {spawn}=generateMacroTower(sim,'GRAMMAR-BLIND-9',1,'MINES',[],false);
  assert.equal(pixelAABBBlocked(sim,spawn.x,spawn.y,p.width,p.height),false);
  p.reset(spawn.x,spawn.y);
  for(let i=0;i<10;i++)p.step(sim,{left:false,right:false,thrust:true,touchAxis:.8});
  assert.ok(p.x>spawn.x+1 && p.y<spawn.y);
});
