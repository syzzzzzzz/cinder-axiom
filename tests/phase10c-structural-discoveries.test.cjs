const test=require('node:test'),a=require('node:assert/strict'),path=require('node:path');
const root=process.env.MININOITA_TEST_BUILD||path.resolve(__dirname,'../.test-build');
const load=name=>require(path.join(root,name));
const {SimulationEngine}=load('core/SimulationEngine'),M=load('core/materials');
const {GameStructures}=load('game/GameStructures'),{Player}=load('gameplay/Player');
const {Enemy}=load('gameplay/EnemyBody'),{Compendium}=load('progression/Compendium');
const {bindDiscoveries}=load('progression/DiscoverySignals');
function run(origin,{fluid,top=75,depth=20,victim}={}){
  const s=new SimulationEngine(104,100),w=s.world,g=new GameStructures(s);
  const fill=(x,y,width,height,m)=>{
    for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)w.set(i,j,m);
  };
  fill(0,95,104,5,M.STONE);
  fill(27,18,16,5,M.STONE);
  if(origin==='collapse')fill(33,23,2,72,M.WOOD);
  else {
    fill(33,8,2,10,M.WOOD);fill(33,5,40,3,M.STONE);fill(73,5,3,90,M.STONE);
  }
  if(fluid)fill(20,top,35,depth,fluid);
  const book=new Compendium(),events=[];
  bindDiscoveries(w,id=>{if(book.record(id,'sandbox'))events.push(id);});
  g.bind(true);
  const e=victim==='enemy'?new Enemy('STONE_TURRET',29,63):undefined;
  const p=victim==='player'?new Player():undefined;
  if(p){p.reset(30,63);p.hp=1;}
  if(origin==='collapse')fill(33,23,2,65,M.AIR);
  else fill(33,10,2,2,M.AIR);
  for(let t=1;t<=105;t++){
    s.ticks=t;g.step(p,e?[e]:[]);
    if(t<17)a.deepEqual(events,[],'warnings alone never qualify');
  }
  let spray=0;
  if(fluid)for(let i=0;i<top*w.width;i++)if(w.mat[i]===fluid)spray++;
  return {book,events,e,p,spray};
}
test('10C: load-bearing removal damages armored enemy for D11; a cut hanging load awards D12 instead',()=>{
  for(const [cause,id,src] of [['collapse','D11','环境坍塌'],['cut','D12','环境刚体砸击']]){
    const {events,e}=run(cause,{victim:'enemy'});
    a.deepEqual(events,[id]);a.equal(e.dead,true);a.equal(e.fatalSource,src);
  }
  a.deepEqual(run('collapse').events,[]);
  a.deepEqual(run('cut').events,[]);
});
test('10C: fatal source distinguishes structural failure from cut-piece crush on a real player',()=>{
  for(const [cause,src] of [['collapse','结构坍塌'],['cut','刚体砸击']]){
    const {p,events}=run(cause,{victim:'player'});
    a.equal(p.dead,true);a.equal(p.lastDamageSource,src);
    a.deepEqual(events,cause==='collapse'?[]:['D12']);
  }
});
test('10C: high-speed cut-piece entry without audio qualifies in water, oil, cryogel; not mist, acid or grazing',()=>{
  for(const fluid of [M.WATER,M.OIL,M.CRYO_GEL]){
    const {events,spray}=run('cut',{fluid});
    a.deepEqual(events,['D12']);a.ok(spray>=2,'a real spray of original material rose above the surface');
  }
  for(const fluid of [M.ACID,M.STEAM])a.deepEqual(run('cut',{fluid}).events,[]);
  a.deepEqual(run('cut',{fluid:M.WATER,depth:1}).events,[]);
  a.deepEqual(run('cut',{fluid:M.WATER,top:24}).events,[],'slow entry cannot become a later high-speed entry');
  a.deepEqual(run('collapse',{fluid:M.WATER}).events,[]);
});
