const test=require('node:test'), a=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Enemy}=require('../.test-build/gameplay/EnemyBody');
const {Wands}=require('../.test-build/gameplay/Wands');
const {bindDiscoveries}=require('../.test-build/progression/DiscoverySignals');
const M=require('../.test-build/core/materials');
function scene(id) {
  const s=new SimulationEngine(220,160),wand=new Wands(),found=new Set();
  s.clear(); wand.startAbyssKit();wand.configure(0,'NONE',id);
  bindDiscoveries(s.world,k=>found.add(k));
  return {s,wand,found};
}
test('L02 needs actual damage to an occluded enemy after a split, not an opaque wall elsewhere',()=>{
  for(const opaque of [false,true]){
    const {s,wand,found}=scene('PRISM_BEAM');
    s.world.set(64,100,M.PRISM_CRYSTAL);
    if(opaque) for(let y=87;y<=98;y++)s.world.set(55,y,M.STONE);
    const mob=new Enemy('MIST_DAMPENER',108,77),hp=mob.hp;
    wand.step(s,15,100,175,100,true,[mob]);
    a(mob.hp<hp);a(found.has('L01'));a.equal(found.has('L02'),opaque);
  }
});
test('L06 measures contiguous energized water; metal bridges do not join its eligible water regions',()=>{
  for(const broken of [true,false]){
    const {s,wand,found}=scene('CHAIN_LIGHTNING');
    for(let y=40;y<82;y++)s.world.set(32,y,broken&&y===60?M.METAL:M.WATER);
    const mob = new Enemy('MIST_DAMPENER',31,76);
    mob.stains.wet=80;
    wand.step(s,10,40,110,40,true,[mob]);
    a(s.world.flags[80*220+32]&M.ELECTRIC);a(found.has('L07'));a.equal(found.has('L06'),!broken);
  }
  const {s,wand,found}=scene('CHAIN_LIGHTNING');
  const dry=new Enemy('MIST_DAMPENER',40,36);
  wand.step(s,10,40,100,40,true,[dry]);
  a(!found.has('L07'));a(!found.has('L06'));
});

test('L05/L08/L09 join registered pixel geometry to real linear production GPU readbacks', t=>{
  const {spawnSync}=require('node:child_process');
  const {LightDiscoveries}=require('../.test-build/render/LightDiscoveries');
  const {LightField}=require('../.test-build/render/LightField');
  const {dressLabOptics}=require('../.test-build/ui/LabOptics');
  const configs=['L05','L08','L09'];
  const recordings={};
  for(const id of configs){
    const s=new SimulationEngine(192,96), w=s.world, v={x:0,y:0,width:192,height:96};
    s.clear();
    const f=new LightField(w,s.particles),d=new LightDiscoveries(),found=new Set();
    bindDiscoveries(w,k=>found.add(k));
    if(id==='L05')dressLabOptics(w);
    else {
      for(let y=28;y<52;y++)for(let x=12;x<24;x++)w.set(x,y,id==='L09'?M.LAVA:M.FIRE);
      if(id==='L08')for(let y=28;y<52;y++)for(let x=24;x<56;x++)w.set(x,y,M.SMOKE);
    }
    f.resize(192,96);f.refresh();
    const ambient=id==='L09'?.04:.12;
    const pin=d.probe(0,w,f,v,ambient,true,id==='L05');
    a(pin,id+' needs physical candidate');a(!found.has(id));
    const js={...v,x:pin.x,y:pin.y,meta:Buffer.from(f.meta).toString('base64'),
      pigment:Buffer.from(f.albedo).toString('base64')};
    const proc=spawnSync('python3',['scripts/verify-gi.py','--discovery-probe'],
      {encoding:'utf8',input:JSON.stringify(js),env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
    if((process.platform==='win32'&&proc.status===9009)||proc.error?.code==='ENOENT'||/EGL unavailable|cannot open shared object file/.test(proc.stderr))
      return t.skip('Native EGL is unavailable; no fabricated photometric readings');
    a.equal(proc.status,0,proc.stderr);
    const {direct,settled}=JSON.parse(proc.stdout);
    const lum=([r,g,b])=>r*.2126+g*.7152+b*.0722;
    const g=settled[1]/settled.reduce((acc,q)=>acc+q,0);
    if(id==='L05'){a(lum(settled)>lum(direct)*1.1,JSON.stringify({direct,settled}));a(g>.4);}
    if(id==='L08') a(lum(settled)>lum(direct),'mist adds real radiance');
    d.accept(pin.id,pin.generation,lum(settled),g);
    a(found.has(id),id+JSON.stringify({direct,settled,pin}));
    recordings[id]={direct,settled};
    const negative=new LightDiscoveries();
    a.equal(negative.probe(0,w,f,v,.3,false,false),undefined,'settings alone or bright ambient are insufficient');
  }
  t.diagnostic(JSON.stringify(recordings));
});
