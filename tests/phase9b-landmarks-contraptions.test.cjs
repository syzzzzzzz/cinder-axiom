const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { LANDMARK_BLUEPRINTS, LANDMARK_BIOMES } = require('../.test-build/gameplay/Landmarks');
const { validateDungeonMap } = require('../.test-build/gameplay/MapValidator');
const { Enemy } = require('../.test-build/gameplay/EnemyBody');

const names = ['ANCIENT_AQUEDUCT','DISTILLATION_TOWER','CRYO_VAULT','PRISM_SANCTUM'];
function scan(w, r, m, x0=0, y0=0, x1=r.width, y1=r.height) {
  let total=0;
  for (let y=r.y+y0; y<r.y+y1; y++) for (let x=r.x+x0; x<r.x+x1; x++) {
    if (w.mat[y*w.width+x]===m) total++;
  }
  return total;
}
function verifyGeometry(w,d) {
  const r=d.landmark, id=r.id;
  assert.equal(r.width,768);
  assert.equal(r.height,id==='DISTILLATION_TOWER'?576:288);
  const rows=LANDMARK_BLUEPRINTS[id];
  assert.equal(rows.length,r.height/16);
  assert.ok(rows.every(row=>row.length===48));
  switch (id) {
    case 'ANCIENT_AQUEDUCT':
      assert.ok(scan(w,r,M.WATER,0,0,768,160)>4000,'deep raised reservoir');
      assert.ok(scan(w,r,M.METAL,0,160,768,288)>48,'conductive floor');
      for (const lx of [7,22,38]) {
        assert.equal(scan(w,r,M.WOOD,lx*16,9*16,lx*16+48,9*16+4),48*4,'complete 48×4 breakable gate');
        assert.equal(scan(w,r,M.WOOD,lx*16,9*16+4,lx*16+48,9*16+5),0,'gate only four pixels thick');
      }
      break;
    case 'DISTILLATION_TOWER': {
      const centroids=[M.ACID,M.ETHER,M.STICKY_TAR].map(m=>{
        let count=0,sum=0;
        for (let y=0;y<r.height;y++) for (let x=16*16;x<32*16;x++) {
          if (w.mat[(r.y+y)*w.width+r.x+x]===m) {count++;sum+=y;}
        }
        assert.ok(count>256,'real chamber contents for '+m);
        return sum/count;
      });
      assert.ok(centroids[0]+64<centroids[1] && centroids[1]+64<centroids[2],'separate vertically ordered chambers');
      assert.ok(scan(w,r,M.CRYSTAL)>512);
      break;
    }
    case 'CRYO_VAULT':
      assert.ok(scan(w,r,M.CRYO_GEL,0,0,384,160)>256);
      assert.ok(scan(w,r,M.OIL,384,0,768,160)>256);
      assert.ok(scan(w,r,M.ICE,0,0,768,160)>512);
      break;
    case 'PRISM_SANCTUM': {
      assert.equal(r.ambientScale,0.12);
      let columns=0, was=false;
      for (let x=0;x<768;x++) {
        let pixels=0;
        for (let y=0;y<288;y++) pixels+=w.mat[(r.y+y)*w.width+r.x+x]===M.PRISM_CRYSTAL;
        const is=pixels>=5*16;
        if(is&&!was) columns++;
        was=is;
      }
      assert.equal(columns,5,'five tall prism columns in actual pixels');
      break;
    }
  }
}
test('9B: four real physical landmarks × ten seeds each pass all five 9A gates after stamping',()=>{
  const s=new SimulationEngine(1600,960), stats={};
  for (const id of names) {
    let retries=0;
    for (let i=0;i<10;i++) {
      const d=generateMacroTower(s,'9b-'+id+'-'+i,1+(i%3),LANDMARK_BIOMES[id],[],i===0,id);
      assert.equal(d.landmark.id,id);
      verifyGeometry(s.world,d);
      for(const k of ['criticalPathReachable','spawnSafe','secretRoomSealed','breachClearanceValid','entitiesUnstuck']) {
        assert.ok(d.validation[k],id+' '+i+': '+k);
      }
      if(i===0) assert.deepEqual(validateDungeonMap(s.world,d),d.validation);
      retries+=d.attempts-1;
    }
    stats[id]={passed:10,retries};
  }
  console.log('9B stamped map sweep:',JSON.stringify(stats));
});

function rig(marker) {
  const { Contraptions }=require('../.test-build/gameplay/Contraptions');
  const s=new SimulationEngine(144,128);
  for (let x=0;x<144;x++) { s.world.set(x,10,M.STONE); s.world.set(x,104,M.STONE); }
  s.dirty.curr.rect(0,0,143,127);
  return {s,c:new Contraptions(s,[marker],'MINES')};
}
function payload(s,m) {
  const p=s.particles;
  let n=s.world.mat.reduce((total,v)=>total+(v===m),0);
  for(let i=0;i<p.count;i++) n+=p.mat[p.active[i]]===m;
  return n;
}
test('9B: a half-cut chain holds; a genuine 2px cut drops the jar and doubles physical damage only on brittle',()=>{
  function drop(brittle) {
    const {s,c}=rig({kind:'C',x:48,y:32,payloadType:'CRYO_JAR'});
    assert.equal(c.chains.length,1);
    const chain=c.chains[0], x=chain.anchorX, y=chain.anchorY+3;
    const e=new Enemy('STONE_TURRET',x-4,70,false,120);
    if (brittle) {
      s.world.set(e.x,e.y,M.CRYO_GEL);
      e.stains.step(s,e.x,e.y,e.width,e.height,false,false);
      s.world.set(e.x,e.y,M.AIR);
      assert.equal(e.stains.brittleTicks,270);
    }
    const bystander=new Enemy('OIL_SLIME',x-4,70);
    const actors=[e,bystander],hp=e.hp, initialY=chain.y;
    assert.equal(s.world.mat[y*144+x],s.world.mat[y*144+x+1]);
    assert.notEqual(s.world.mat[y*144+x],M.AIR);
    s.brush(x,y,0,M.AIR); c.step(actors);
    assert.equal(chain.state,'HANGING');
    s.brush(x+1,y,0,M.AIR); c.step(actors);
    assert.equal(chain.state,'FALLING');
    let velocityAtHit, released=0;
    for(let t=0;t<120;t++) {
      const before=e.hp;
      c.step(actors);
      if(e.hp<before) velocityAtHit=chain.vy;
      released=Math.max(released,payload(s,M.CRYO_GEL));
      s.step();
    }
    assert.equal(chain.state,'SHATTERED');
    assert.equal(bystander.dead,true);
    assert.equal(bystander.env,true);
    assert.equal(bystander.fatalSource,'环境断链');
    assert.equal(c.chainKills,1);
    assert.ok(chain.y>initialY && velocityAtHit>0 && released>0);
    return {loss:hp-e.hp,velocityAtHit};
  }
  const a=drop(false),b=drop(true);
  assert.equal(a.velocityAtHit,b.velocityAtHit);
  assert.equal(a.loss,45+Math.round(a.velocityAtHit*0.25));
  assert.equal(b.loss,2*a.loss);
  console.log('9B chain impact:',JSON.stringify({vy:a.velocityAtHit,normal:a.loss,brittle:b.loss}));
});
test('9B: broken valve produces directional Euler flow and fluid in 60 ticks, stops on tick 270',()=>{
  for (const dirX of [-1,1]) {
    const {s,c}=rig({kind:'V',x:72,y:55,dirX,fluidType:'OIL'});
    const v=c.valves[0];
    assert.equal(v.hp,25);
    c.damageAt(v.x,v.y,3,24); assert.equal(v.state,'INTACT');
    c.damageAt(v.x,v.y,3,1);
    let maxFlow=0;
    for(let n=1;n<=270;n++) {
      const before=payload(s,M.OIL);
      c.step([]);
      if(n===1) assert.ok([3,4].includes(payload(s,M.OIL)-before),'3–4 real particles at first tick');
      if(n<270) assert.equal(v.state,'SPRAYING');
      s.step();
      if(n<=60) {
        for(let d=4;d<=24;d+=4) maxFlow=Math.max(maxFlow,dirX*s.airflow.velocityX(v.x+dirX*d,v.y));
      }
      if(n===60) assert.ok(maxFlow>0.15 && payload(s,M.OIL)>0,'flow='+maxFlow);
    }
    assert.equal(v.state,'DEPLETED');
    console.log('9B valve peak downstream:',dirX,maxFlow);
    assert.equal(v.remainingSec,0);
    const after=payload(s,M.OIL);
    for(let n=0;n<20;n++) c.step([]);
    assert.equal(payload(s,M.OIL),after,'no emission after depletion');
  }
});
test('9B: vats survive sub-threshold damage, then eject both preloaded materials as moving debris',()=>{
  for(const [mix,a,b] of [['ETHER_OIL',M.ETHER,M.OIL],['CRYO_WATER',M.CRYO_GEL,M.WATER],
    ['ACID_TAR',M.ACID,M.STICKY_TAR]]) {
    const {s,c}=rig({kind:'K',x:66,y:57,mixType:mix});
    const vat=c.vats[0];
    assert.equal(vat.hp,20);
    c.damageAt(vat.x,vat.y,3,19); c.step([]);
    assert.equal(vat.intact,true);
    c.damageAt(vat.x,vat.y,3,1); c.step([]);
    assert.equal(vat.intact,false);
    assert.ok(payload(s,a)>0 && payload(s,b)>0,mix);
    let moving=0;
    const p=s.particles;
    for(let n=0;n<p.count;n++) {
      const i=p.active[n];
      if ((p.mat[i]===a||p.mat[i]===b) && Math.hypot(p.vx[i],p.vy[i])>0) {
        assert.ok(Math.hypot(p.x[i]-vat.x,p.y[i]-vat.y)<=19);
        moving++;
      }
    }
    assert.ok(moving>0,'velocity-carrying physical fragments: '+mix);
  }
});
