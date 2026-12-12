const test=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {BIOME_IDS}=require('../.test-build/gameplay/Biomes');
const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
const {binaryBiomeTiles,computeBiomeMorphometrics}=require('../.test-build/gameplay/MapValidator');
const {AIR,phase,SOLID}=require('../.test-build/core/materials');
const {naturalBasinReadings}=require('../.test-build/gameplay/NaturalFluids');

const classWidth={global:[.38,.62],entrance:[.36,.50],middle:[.48,.64],climax:[.30,.46],
  landmarkArea:[.20,.28],landmarkSolidity:[.22,.42]};
function assertPacing(p,key){
  assert.ok(p,key+' validator pacing');
  for(const [metric,[min,max]] of Object.entries(classWidth)){
    assert.ok(p[metric]>=min && p[metric]<=max,`${key} ${metric}: ${p[metric]}`);
  }
  assert.ok(p.middle>p.entrance && p.middle>p.climax,key+' density peak');
  assert.ok(p.sealedCount>=1,key+' physical sealed secret');
}
function assertNaturalPools(w,key){
  const basins=naturalBasinReadings(w);
  assert.ok(basins.length>0,key+' physical pools');
  assert.ok(basins.some(b=>b.width>=24&&b.height>=7),key+' at least one full reservoir');
  for(const b of basins){
    assert.ok(b.ticks>=25 && b.ticks<=40,key+' pre-settle ticks');
    assert.ok(b.injected>0 && b.retained===b.injected,key+' settlement conserves matter');
    let physical=0;
    for(let y=b.y;y<b.y+b.height;y++)for(let x=b.x;x<b.x+b.width;x++){
      if(w.mat[y*w.width+x]===b.material)physical++;
    }
    assert.ok(physical>=b.afterSpillInBasin,key+' settled inventory in physical raster');
    if(b.width>=24 && b.height>=7){
      assert.ok(b.moves>0 && b.floorRelief>=2,key+' moves and irregular bottom');
      assert.ok(b.fillFraction<0.96 && b.shorelineLevels>=2,key+' no quadrilateral fill');
      assert.ok(b.groundedColumns/b.wetColumns>=0.88,key+' supported shoreline');
    }
  }
  return {poolCount:basins.length,settleMoves:basins.reduce((n,b)=>n+b.moves,0),
    minBedRelief:Math.min(...basins.map(b=>b.floorRelief)),maxRectangularity:Math.max(...basins.map(b=>b.fillFraction))};
}

function ventConnects(world,vent,open){
  const c=vent.chamber,pad=22,x0=c.x-pad,y0=c.y-pad,w=c.width+2*pad,h=c.height+2*pad;
  const q=new Int32Array(w*h),seen=new Uint8Array(w*h);
  q[0]=Math.floor(w/2)+Math.floor(h/2)*w;seen[q[0]]=1;
  let head=0,end=1;
  while(head<end){
    const p=q[head++],x=p%w,y=Math.floor(p/w);
    if(!x||!y||x===w-1||y===h-1)return true;
    for(const j of [p-1,p+1,p-w,p+w]){
      if(seen[j])continue;
      seen[j]=1;
      const xx=x0+j%w,yy=y0+Math.floor(j/w);
      const cleared=open&&xx>=vent.x&&xx<vent.x+vent.width&&yy>=vent.y&&yy<vent.y+vent.height;
      const m=world.mat[yy*world.width+xx];
      if(!cleared&&m!==AIR&&phase[m]===SOLID)continue;
      q[end++]=j;
    }
  }
  return false;
}
test('six grammar fingerprints: 60 independently validated full-size physical maps',()=>{
  const s=new SimulationEngine(32,32),scores={},retries={},ranges={};
  for(const biome of BIOME_IDS){
    const runs=scores[biome]=[];retries[biome]=[];
    for(let i=0;i<10;i++){
      const seed='morphology-'+Math.imul(i+1,0x45d9f3b).toString(36);
      const level=generateMacroTower(s,seed,1+(i%4),biome,[],i===0);
      const key=biome+'/'+seed;retries[biome].push(level.attempts-1);
      for(const gate of ['criticalPathReachable','spawnSafe','secretRoomSealed','breachClearanceValid','entitiesUnstuck']){
        assert.equal(level.validation[gate],true,key+' '+gate);
      }
      const r=computeBiomeMorphometrics(binaryBiomeTiles(s.world));
      assertPacing(level.validation.pacing,key);
      const fluids=assertNaturalPools(s.world,key);
      const stats=Object.fromEntries(Object.entries(level.validation.pacing).filter(([,v])=>typeof v==='number'));
      runs.push({...r,...stats,...fluids});
      assert.ok(biome==='CRYSTAL_HALL'?r.bilateralSymmetry>=0.72:r.bilateralSymmetry<0.55,key+' mirror');
      assert.ok(r.maxUnobstructedRectTiles<0.50*96*54,key+' unobstructed void less than half');
      if(biome==='CORROSIVE'){
        const vents=level.biomeDevices.filter(d=>d.kind==='vent');
        assert.ok(vents.length>=3 && r.sealedVentChambers>=3,key+' chambers');
        for(const v of vents){
          assert.equal(ventConnects(s.world,v,false),false,key+' sealed');
          assert.equal(ventConnects(s.world,v,true),true,key+' released through real window');
        }
      }
    }
  }
  for(const id of BIOME_IDS){
    const r=ranges[id]={};
    for(const key of [...Object.keys(scores[id][0]),'retries']){
      const values=(key==='retries'?retries[id]:scores[id].map(x=>x[key])).slice().sort((a,b)=>a-b);
      r[key]={min:values[0],median:(values[4]+values[5])/2,max:values[9]};
    }
  }
  console.log('Biometric60 '+JSON.stringify(ranges));
  const mean=(id,k)=>scores[id].reduce((a,r)=>a+r[k],0)/scores[id].length;
  assert.ok(mean('MINES','horizVertRatio')>1.35*mean('FLOODED','horizVertRatio'));
  assert.ok(mean('FLOODED','organicSmoothRatio')>1.15*mean('MINES','organicSmoothRatio'));
  // Distinguish macro shapes without color or a brittle single-feature cutoff. Train without the sample under test.
  const shape=r=>[Math.log(r.horizVertRatio),r.orthogonalRatio*4,r.diagonal45Ratio*7,
    r.organicSmoothRatio*4,r.bilateralSymmetry*2,r.maxUnobstructedRectTiles/400];
  let correct=0;
  for(const id of BIOME_IDS) for(const sample of scores[id]){
    const target=shape(sample);
    const rank=BIOME_IDS.map(biome=>{
      const others=scores[biome].filter(r=>r!==sample).map(shape);
      const delta=target.reduce((acc,v,j)=>{
        const centroid=others.reduce((sum,r)=>sum+r[j],0)/others.length;
        return acc+(v-centroid)**2;
      },0);
      return {biome,delta};
    }).sort((a,b)=>a.delta-b.delta);
    correct+=Number(rank[0].biome===id);
  }
  assert.ok(correct>=54,'Blind morphology recognition: '+correct+'/60');
  console.log('Phase9dBlind '+JSON.stringify({geometricNearestCentroidCorrect:correct,total:60}));

  for(const id of BIOME_IDS){
    if(id!=='MINES')assert.ok(mean('MINES','orthogonalRatio')>mean(id,'orthogonalRatio'),id+' orthogonal');
    if(id!=='FROZEN_VAULT'){
      assert.ok(mean('FROZEN_VAULT','diagonal45Ratio')>1.10*mean(id,'diagonal45Ratio'),id+' diagonal');
    }
  }
});

test('appearance is not a fingerprint: identical solids stay identical after a material/palette swap',()=>{
  const {GridWorld}=require('../.test-build/core/GridWorld');
  const {STONE,CRYSTAL}=require('../.test-build/core/materials');
  const worlds=[new GridWorld(400,240),new GridWorld(400,240)];
  for(let y=0;y<240;y++)for(let x=0;x<400;x++){
    if(y<12||y>=228||x<12||x>=388||(x>60&&x<98&&y<152)){
      worlds[0].set(x,y,STONE);worlds[1].set(x,y,CRYSTAL);
    }
  }
  const [a,b]=worlds.map(w=>computeBiomeMorphometrics(binaryBiomeTiles(w)));
  assert.deepEqual(a,b);
  assert.ok(a.maxCavityTiles>100 && a.bilateralSymmetry<0.55);
  assert.ok(a.maxUnobstructedRectTiles>0 && a.maxUnobstructedRectTiles<a.maxCavityTiles);
});

test('door geometry and spawn hazards cannot be certified from names or fixtures alone',()=>{
  const {GridWorld}=require('../.test-build/core/GridWorld');
  const {validateDungeonMap}=require('../.test-build/gameplay/MapValidator');
  const {STONE,WATER}=require('../.test-build/core/materials');
  const w=new GridWorld(320,224);
  const rect=(x,y,width,height,m)=>{
    for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)w.set(i,j,m);
  };
  rect(0,160,320,16,STONE);rect(208,80,96,16,STONE);
  rect(208,96,16,64,STONE);rect(288,96,16,64,STONE);
  const d={grammar:{},spawn:{x:40,y:154},exit:{x:168,y:154},secret:{x:262,y:154},
    secretWall:{x:208,y:96,width:16,height:64,side:-1},entities:[],oneWayPlatforms:[],breaches:[]};
  assert.equal(validateDungeonMap(w,d).valid,true);
  // The official wall is physically intact, but opening it would only lead into a second barricade.
  rect(240,96,16,64,STONE);
  assert.equal(validateDungeonMap(w,d).secretRoomSealed,false);
  rect(105,140,3,12,WATER);
  assert.equal(validateDungeonMap(w,d).spawnSafe,false);
});

test('decoration budget is floor-wide, requires real distance and caps total placed stamps',()=>{
  const {DungeonDecorationBudget}=require('../.test-build/gameplay/DungeonDecorationBudget');
  const budget=new DungeonDecorationBudget();
  assert.ok(budget.claim('window',100,100,3));
  assert.equal(budget.claim('window',125,170,3),false);
  assert.equal(budget.claim('window',100,291,3),false);
  assert.ok(budget.claim('window',100,292,3));
  assert.ok(budget.claim('window',300,100,3));
  assert.equal(budget.claim('window',1000,600,3),false);
  assert.ok(budget.claim('pipe',100,100,3));
});

function correlation(a,b){
  let aa=0,bb=0,ab=0,av=0,bv=0;
  for(let i=0;i<a.length;i++){
    av+=a[i];bv+=b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];ab+=a[i]*b[i];
  }
  return (ab-av*bv/a.length)/Math.sqrt((aa-av*av/a.length)*(bb-bv*bv/b.length));
}

test('six walls and six backdrops have distinct achromatic structural fingerprints',()=>{
  const styles=require('../.test-build/render/BiomeWallStyles');
  const edges=(sample,id)=>{
    const luma=(x,y)=>{
      const c=sample(id,x,y);
      return 0.2126*(c&255)+0.7152*((c>>>8)&255)+0.0722*((c>>>16)&255);
    };
    const out=[];
    for(let y=71;y<199;y++)for(let x=29;x<221;x++){
      const p=luma(x,y);
      out.push(luma(x+1,y)-p,luma(x,y+1)-p);
    }
    return out;
  };
  const max={};
  for(const name of ['biomeWallPixel','biomeBackdropPixel']){
    const samples=BIOME_IDS.map(id=>edges(styles[name],id));
    max[name]=0;
    for(let i=0;i<samples.length;i++)for(let j=i+1;j<samples.length;j++){
      const r=Math.abs(correlation(samples[i],samples[j]));
      assert.ok(Number.isFinite(r)&&r<0.35,`${name}: ${BIOME_IDS[i]} vs ${BIOME_IDS[j]} r=${r}`);
      max[name]=Math.max(max[name],r);
    }
  }
  console.log('Phase9dTexture '+JSON.stringify(max));
});

test('wall albedo does not modify material or light transmission',()=>{
  const {GridWorld}=require('../.test-build/core/GridWorld');
  const {paintDungeonMasonry}=require('../.test-build/gameplay/DungeonMasonry');
  const {STONE,METAL,ICE,CRYSTAL}=require('../.test-build/core/materials');
  const w=new GridWorld(128,96);
  for(let y=20;y<78;y++)for(let x=5;x<122;x++) w.set(x,y,[STONE,METAL,ICE,CRYSTAL][(x>>5)&3]);
  const before=w.mat.slice(), meta=w.lightMetaRGBA.slice();
  for(const id of BIOME_IDS){
    paintDungeonMasonry(w,id);
    assert.deepEqual(w.mat,before,id);
    assert.deepEqual(w.lightMetaRGBA,meta,id);
  }
});
