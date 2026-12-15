const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {dungeon,resume}=require('./expedition.cjs');
const {EVENT_WEIGHT,eventDeck,makeEvent}=require('../.test-build/gameplay/events/RandomEventRegistry');
const {mountEvent}=require('../.test-build/gameplay/events/EventRooms');
const {solveEvent,useEvent,contactEvent}=require('../.test-build/gameplay/events/RandomEventSolvers');
const {tunedDischarge}=require('../.test-build/gameplay/RigPhysics');
const {attune}=require('../.test-build/gameplay/Expedition');
const {eventText}=require('../.test-build/i18n/Expedition');
test('27 bilingual events, no repeats until deck runs out, biome weights affect draws',()=>{
  assert.equal(Object.keys(EVENT_WEIGHT).length,27);
  const seen=[];
  let variation=false;
  for(let n=1;seen.length<27;n++){
    const deck=eventDeck('DECK',n,false,seen,'MINES');
    variation ||= String(deck)!==String(eventDeck('DECK',n,false,seen,'FOUNDRY'));
    for(const id of deck){
      assert.ok(eventText(id) && eventText(id,true));
      assert.ok(!seen.includes(id));seen.push(id);
    }
  }
  assert.ok(variation);
});
test('15 optional rooms resolve through their actual contacts and reject unsafe shortcuts',async()=>{
  const d=dungeon('WORKSHOP'),w=d.sim.world,p=d.wizard.player,x=510,y=380,r=d.run;
  let q;
  const set=(i,j,m)=>w.set(x+i,y-j,m,true);
  const make=id=>{
    for(let i=-17;i<=17;i++)for(let j=0;j<=20;j++)set(i,j,j?M.AIR:M.STONE);
    p.reset(x-3,y-13);p.kickCooldown=0;
    q=makeEvent(id,x,y,0);r.expedition.events=[q];mountEvent(d,q);
  };
  const solve=(n=1)=>{for(let j=0;j<n;j++)solveEvent(d,q);};
  const state=(expected='complete')=>assert.equal(q.state,expected,q.id);
  const hit=(rig={},blast=0,slam=0,side=0)=>contactEvent(d,x+side,y-4,rig,blast,slam);
  make('steam_turbine_cache');set(0,4,M.WATER);set(-2,5,M.FIRE);solve(22);state();
  for(const burn of [true,false]){
    make('siphon_oil_cistern');const gold=r.gold;
    if(burn)set(0,9,M.FIRE);
    hit({},10);solve(32);state();assert.equal(r.gold-gold,burn?20:40);
  }
  make('cryo_seal_vault');set(0,9,M.FIRE);solve(16);set(0,9,M.CRYO_GEL);solve();
  state('active');p.kickCooldown=18;solve();state();
  make('prism_beam_lock');hit({FIELD_MOD:'magnet'},0,0,-4);solve();state('active');
  hit({FIELD_MOD:'magnet'},0,0,4);solve();state();
  make('resonance_bell_shrine');
  for(const n of [0,28,88,148]){r.activeTicks=n;hit({},0,12);}state();
  make('smoke_sensor_trap');solve();state('failed');
  make('smoke_sensor_trap');for(let i=0;i<5;i++)set(i,8,M.SMOKE);solve();state();
  make('counterweight_bridge');for(let i=-6;i<6;i++)set(i,3,M.ROCK);solve();state();
  make('fragile_stalactite_nest');hit({},12);state('failed');
  make('fragile_stalactite_nest');set(0,4,M.ICE);solve();state();
  make('blast_furnace_sluice');useEvent(d,q);solve(20);state();
  make('eddy_brake_pendulum');hit({FIELD_MOD:'flux'});solve(60);state();
  make('thermite_weld_safe');set(0,5,M.FIRE);solve();state('active');set(1,5,M.IRON);solve();state();
  make('acid_etch_circuit');set(4,3,M.ACID);solve();state('failed');
  make('acid_etch_circuit');set(-5,4,M.ACID);solve(3);state('shop');
  make('thermal_overclock_bench');useEvent(d,q);state();attune(d);
  const wand=d.wizard.wands,slot=wand.slots[wand.selected];
  assert.ok(wand.tuning.overclock);
  let damage=0;slot.heat=99.9;
  tunedDischarge(slot,1,0,wand.tuning,{vx:0,vy:0,hurt:n=>damage+=n});
  assert.equal(damage,11);
  make('vacuum_pressure_bet');useEvent(d,q);set(-11,8,M.AIR);solve();state('failed');
  make('vacuum_pressure_bet');useEvent(d,q);solve(479);state('active');solve();state();
  assert.equal(p.hp,p.maxHp);
  make('alchemist_blood_distiller');p.hp=25;assert.equal(useEvent(d,q),false);
  p.hp=60;const before=r.ascension.charge;useEvent(d,q);state();
  assert.equal(p.hp,35);assert.equal(r.ascension.charge,before+4);
  assert.equal((await resume(d)).run.expedition.overclock,wand.selected);
});
