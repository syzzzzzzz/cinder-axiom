const test=require('node:test');
const assert=require('node:assert/strict');
const { KeyBindings }=require('../.test-build/input/KeyBindings');
const { GamepadControls }=require('../.test-build/input/GamepadControls');

test('action remap survives reload; duplicate, reserved, corrupt and forbidden storage cannot steal shortcuts',()=>{
  let raw;
  const store={getItem:()=>raw,setItem:(k,v)=>{raw=v;}};
  const keys=new KeyBindings(store);
  keys.remap('left','KeyQ');
  keys.remap('interact','KeyA');
  const reloaded=new KeyBindings(store);
  assert.equal(reloaded.resolve('KeyA'),'KeyE');
  assert.equal(reloaded.resolve('KeyE'),'');
  assert.equal(reloaded.resolve('KeyQ'),'KeyA');
  for(const key of ['KeyD','Tab','Escape','Space','Enter','F1','ArrowRight','Digit2','KeyJ','KeyI','KeyM','KeyN']){
    reloaded.remap('left',key);
    assert.equal(reloaded.resolve('KeyQ'),'KeyA');
    assert.equal(reloaded.resolve(key),key);
  }
  raw=raw.replace('KeyQ','KeyD');
  assert.equal(new KeyBindings(store).get('left'),'KeyA');
  const fail=()=>{throw Error('preferences blocked');};
  const blocked=new KeyBindings({getItem:fail,setItem:fail});
  assert.match(blocked.remap('kick','KeyZ'),/仅本次/);
  assert.equal(blocked.resolve('KeyZ'),'KeyF');
  reloaded.reset();
  assert.equal(new KeyBindings(store).resolve('KeyE'),'KeyE');
});

test('keyup uses keydown identity even after remapping, with multi-key aliases and blur clearing',()=>{
  const k=new KeyBindings();
  k.press('KeyA','left'); k.press('ArrowLeft','left');
  k.remap('left','KeyQ');
  assert.equal(k.release('ArrowLeft'),null);
  assert.equal(k.release('KeyA'),'left');
  k.press('Space','thrust'); k.press('KeyW','thrust'); k.press('KeyC','cast');
  assert.equal(k.release('Space'),null);
  k.clear();
  assert.equal(k.down('thrust'),false);
  assert.equal(k.down('cast'),false);
});

function fixture(){
  const keys=new KeyBindings(), edges=[];
  const pad=new GamepadControls(keys,k=>edges.push(k));
  const w={input:{touchAxis:0,thrust:false},player:{x:30,y:10,width:8,height:12},casting:false,fireTap:false};
  const buttons=Array.from({length:16},()=>({pressed:false,value:0}));
  const device={index:2,axes:[0,0,0,0],buttons};
  const sample=(held,play=true,paused=false)=>{
    buttons.forEach((b,i)=>{b.pressed=held.includes(i);});
    pad.sample(w,false,play,paused,device);
  };
  return {keys,edges,pad,w,device,sample};
}

test('standard pad synthetic sample: radial deadzone, analog movement, press edges and exact disconnect',()=>{
  const {edges,pad,w,device,sample}=fixture();
  device.axes=[.19,0,.1,.1];
  sample([]);
  assert.equal(w.aimX,undefined);
  assert.equal(w.input.touchAxis,0);
  device.axes=[-.6,0,0,1];
  const held=[0,1,2,3,7,13];
  sample(held); sample(held);
  assert.deepEqual(edges,['interact','roll','kick','slam']);
  assert.ok(Math.abs(w.input.touchAxis+.5)<1e-6);
  assert.deepEqual([w.aimX,w.aimY],[34,116]);
  assert.ok(w.input.thrust&&w.casting&&w.fireTap);
  pad.clear(w,false,1);
  assert.ok(w.casting);
  pad.sample(w,false,true,false,null);
  assert.deepEqual([w.input.touchAxis,w.input.thrust,w.casting,w.fireTap],[0,false,false,false]);
  sample(held);
  assert.equal(edges.length,4);
  device.axes=[0,0,0,0];sample([]);sample([5]);sample([5]);
  assert.equal(edges.at(-1),'next');
});

test('Start toggles once per edge, pause ignores held controls, keyboard thrust survives pad loss',()=>{
  const {keys,edges,pad,w,sample}=fixture();
  sample([9]);sample([9],false,true);sample([1,9],false,true);
  assert.deepEqual(edges,['pause']);
  sample([],false,true);sample([9],false,true);
  assert.deepEqual(edges,['pause','pause']);
  sample([]);sample([0]);
  keys.press('Space','thrust');
  pad.clear(w,false);
  assert.equal(w.input.thrust,true);
});
