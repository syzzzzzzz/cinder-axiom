const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const M=require('../.test-build/core/materials');
const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
const {ROOM_BLUEPRINTS}=require('../.test-build/gameplay/RoomBlueprints');
const {stampGrammarTower}=require('../.test-build/gameplay/GrammarTower');
const {GrammarCanvas}=require('../.test-build/gameplay/GrammarCanvas');
const {planLandmarkFirst}=require('../.test-build/gameplay/LandmarkFirstGen');
const {installBlueprint}=require('../.test-build/gameplay/GrammarBlueprints');

const samples=[
  ['MINES',11],['FROZEN_VAULT',0],['FOUNDRY',0],['FROZEN_VAULT',8],
  ['CORROSIVE',3],['MINES',1],['FLOODED',8],['CRYSTAL_HALL',1],
  ['CRYSTAL_HALL',2],['FROZEN_VAULT',1],['FROZEN_VAULT',2],['CRYSTAL_HALL',16],
];

function checkRaster(w,level,b) {
  const pattern=ROOM_BLUEPRINTS[b.id];
  let boards=0,marks=0;
  for(let row=1;row<17;row++)for(let col=1;col<23;col++){
    const glyph=pattern[row][b.mirrored?23-col:col];
    const x=(b.x+col)*16,y=(b.y+row)*16;
    const sample=(dx,dy)=>w.mat[(y+dy)*w.width+x+dx];
    const here=p=>p.x>=x&&p.x<x+16&&p.y>=y&&p.y<y+16;
    assert.equal(level.tileGrid[b.y+row][b.x+col],glyph,b.id+' interior glyph');
    if(glyph==='='){
      assert.equal(sample(8,13),M.WOOD);
      assert.ok(level.oneWayPlatforms.some(p=>p.x===x&&p.y===y+12));
      boards++;
    }
    if('pc#X'.includes(glyph)){
      const material={p:M.PRISM_CRYSTAL,c:M.CRYSTAL,'#':M.STONE,X:M.GUNPOWDER}[glyph];
      assert.equal(sample(8,8),material,b.id+' '+glyph+' at '+col+','+row);
    }
    if('ECVK'.includes(glyph)){
      assert.ok(level.entities.some(p=>p.kind===glyph&&here(p)),b.id+' '+glyph);
      marks++;
    }
    if(glyph==='L')assert.ok(level.chests.some(here));
  }
  assert.ok(boards>0&&marks>0);
  for(let col=0;col<24;col++)if(b.rows[17][col]==='B'){
    const x=(b.x+col)*16+8,y=(b.y+17)*16;
    assert.equal(w.mat[y*w.width+x],M.WOOD);
    assert.ok(level.weakPoints.some(p=>p.y===y&&p.x<=x&&x<p.x+p.width));
    assert.equal(w.mat[(y-3)*w.width+x],M.WATER);
  }
}

test('15.1 production side rooms: 11 authored rasters across six biomes, not a list of claimed ids',()=>{
  const s=new SimulationEngine(32,32), seen=new Set();
  for(const [biome,index] of samples){
    const seed='bp-'+index;
    const level=generateMacroTower(s,seed,1,biome,[],false);
    const room=level.blueprintPlacement;
    assert.ok(room,biome+' '+seed+' '+level.blueprintFallback);
    assert.ok(level.validation.valid&&level.validation.pacingValid&&level.validation.secretRoomSealed);
    assert.ok(level.blueprintIds.includes(room.id));
    const key=seed+'|1'+(level.attempts===1?'':'|retry:'+(level.attempts-1));
    const g=new GrammarCanvas(key+'|'+biome), route=planLandmarkFirst(g,biome);
    const original=route.map(({x,y})=>g.tiles[y][x]);
    assert.deepEqual(installBlueprint(g,route,biome,key),room);
    assert.deepEqual(route.map(({x,y})=>g.tiles[y][x]),original);
    checkRaster(s.world,level,room);
    seen.add(room.id);
  }
  assert.deepEqual([...seen].sort(),Object.keys(ROOM_BLUEPRINTS).sort());
  console.log('GrammarTower '+seen.size+'/11 physical stamps in '+new Set(samples.map(p=>p[0])).size+' biomes');
});

test('15.1 inaccessible side stamp restores the original physical draft and cannot count toward coverage',()=>{
  const s=new SimulationEngine(32,32), key='bp-0|1';
  const hash=()=>createHash('sha256').update(s.world.mat).digest('hex');
  const rejected=stampGrammarTower(s,key,1,'MINES',[],false);
  assert.match(rejected.blueprintFallback,/unreachable/);
  assert.equal(rejected.blueprintPlacement,undefined);
  assert.equal(rejected.blueprintIds.length,1);
  const digest=hash();
  const original=stampGrammarTower(s,key,1,'MINES',[],false,'original');
  assert.equal(hash(),digest);
  assert.deepEqual(rejected.entities,original.entities);
  assert.deepEqual(rejected.tileGrid,original.tileGrid);
});
