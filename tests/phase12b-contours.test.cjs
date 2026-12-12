const test = require('node:test');
const assert = require('node:assert/strict');
const { marchingSquares } = require('../.test-build/physics/MarchingSquares');
const { RigidBodySystem } = require('../.test-build/physics/RigidBody2D');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { DirtyChunkManager } = require('../.test-build/core/DirtyChunkManager');
const { STONE } = require('../.test-build/core/materials');

test('marching squares preserves a hole, simplifies flat edges and resolves 4-connected saddle cases', () => {
  const width=24,cells=new Set();
  for(let y=0;y<12;y++)for(let x=0;x<12;x++)if(x<3||x>=9||y<3||y>=9)cells.add(y*width+x);
  let rings=marchingSquares(cells,width,6,6);
  assert.equal(rings.length,2);
  assert.deepEqual(rings.map(r=>r.x.length),[8,8]);
  cells.clear();cells.add(0);cells.add(1+width);
  rings=marchingSquares(cells,width,0,0);
  assert.equal(rings.length,2);
  assert.ok(rings.every(r=>r.x.length===4));
});

test('a disconnected or duplicated extraction request never removes a pixel', () => {
  const w=new GridWorld(44,32),r=new RigidBodySystem(w,new DirtyChunkManager(44,32));
  const ids=[];
  for(let y=4;y<8;y++)for(let x=4;x<12;x++){
    const xx=x>8?x+4:x;w.set(xx,y,STONE);ids.push(xx+y*w.width);
  }
  assert.equal(r.extract(ids),-1);
  assert.equal(r.extract([...ids,ids[0]]),-1);
  assert.equal(r.extract(ids,NaN),-1);
  assert.ok(ids.every(i=>w.mat[i]===STONE));
});

test('dynamic contour contact transfers impulse between bodies; a separate body can traverse a ring hole', () => {
  const w=new GridWorld(100,100), r=new RigidBodySystem(w,new DirtyChunkManager(100,100));
  function shape(x,y,ww,hh,vx,hole=false){
    const ids=[];
    for(let j=0;j<hh;j++)for(let i=0;i<ww;i++){
      if(hole && i>=2&&j>=2&&i<ww-2&&j<hh-2)continue;
      w.set(x+i,y+j,STONE);ids.push((y+j)*w.width+x+i);
    }
    assert.ok(r.extract(ids,vx)>=1);
    return r.bodies.at(-1);
  }
  const left=shape(10,10,6,6,2),right=shape(20,10,6,6,0);
  for(let i=0;i<5;i++)r.step();
  assert.ok(r.pairContacts>0);assert.ok(left.vx<1.5);assert.ok(right.vx>.5);
  r.clear();
  shape(30,30,24,24,0,true);
  shape(39,39,5,5,0);
  for(let i=0;i<3;i++)r.step();
  assert.equal(r.pairContacts,0);
});

test('a dense body sinks and settles; displaced water retains heat, charge, color and exact pixel count', () => {
  const {WATER,METAL}=require('../.test-build/core/materials');
  const w=new GridWorld(72,80), r=new RigidBodySystem(w,new DirtyChunkManager(72,80));
  const ids=[];
  for(let x=0;x<72;x++)w.set(x,70,STONE);
  for(let y=50;y<70;y++)for(let x=10;x<60;x++){
    const i=y*w.width+x;w.set(x,y,WATER);w.temp[i]=22+y;w.charge[i]=i;w.colorRGBA[i]=i+2;
  }
  function waterState(){
    const packets=[];
    for(let i=0;i<w.size;i++)if(w.mat[i]===WATER)packets.push([w.temp[i],w.charge[i],w.colorRGBA[i]].join('/'));
    return packets.sort();
  }
  const water=waterState();
  for(let y=38;y<42;y++)for(let x=25;x<33;x++){w.set(x,y,METAL);ids.push(y*w.width+x);}
  assert.ok(r.extract(ids)>=1);
  for(let i=0;i<160 && r.count;i++)r.step();
  assert.equal(r.settled,1);assert.deepEqual(waterState(),water);
  assert.equal(w.mat.filter(m=>m===METAL).length,32);
});
