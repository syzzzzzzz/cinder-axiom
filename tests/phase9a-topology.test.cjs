const test = require('node:test');
const a = require('node:assert/strict');
const {createMacroLayout, N, E, S, W} = require('../.test-build/gameplay/MacroLayout');
const {Player} = require('../.test-build/gameplay/Player');
const {OptionalRoom} = require('../.test-build/gameplay/OptionalRoom');
const {SimulationEngine} = require('../.test-build/core/SimulationEngine');
const {BIOME_IDS} = require('../.test-build/gameplay/Biomes');
test('9A seed plans preserve reciprocal doors, adjacent secret, continuous reserved slot and real branch', () => {
  const paths = new Set();
  for (let i = 0; i < 90; i++) {
    const b = BIOME_IDS[i%6], p = createMacroLayout('PATH-' + i, b), c = p.cells;
    a.deepEqual(p,createMacroLayout('PATH-' + i,b));
    a.ok(p.start === 0 || p.start === 3); a.ok(p.exit >= 8);
    a.equal(c[p.secret].openMask, 0); a.equal(Math.abs(p.secret - p.secretNeighbor),1);
    a.ok(p.main.includes(p.secretNeighbor)); a.ok(p.branch.length >= 1 && p.branch.length <= 2);
    a.equal(c.filter(c=>c.reserved).length, p.landmark.height * 2);
    a.equal(c[p.start].reserved || c[p.exit].reserved || c[p.secret].reserved, false);
    p.branch.forEach(q => a.ok(!c[q].reserved && !p.main.includes(q)));
    const inside=p.main.map(q=>c[q].reserved), i0=inside.indexOf(true), i1=inside.lastIndexOf(true);
    a.ok(i0>0 && i1<inside.length-1); a.ok(inside.slice(i0,i1+1).every(Boolean));
    for (const room of c) for (const [bit, opposite,d] of [[N,S,-4],[S,N,4],[E,W,1],[W,E,-1]]) {
      if(room.openMask&bit) a.ok(c[room.index+d]?.openMask & opposite);
    }
    paths.add(p.main.join(','));
  }
  a.ok(paths.size >= 12);
});
test('9A cursed reward is immediate, physical vulnerability is selective, gate counts actual floor kills', () => {
  const sim=new SimulationEngine();
  const base={macro:{branch:[1]},rooms:[{}, {x:20,y:20,width:40,height:70}],
    chests:[{x:27,y:42}],enemies:[]};
  const make=depth=>new OptionalRoom(sim,base,base,depth,[]);
  let n=0; const curse=make(1);
  a.equal(curse.variant,'cursed'); a.ok(curse.use({},()=>n++)); a.equal(n,1);
  a.equal(curse.use({},()=>n++),false);
  const door=make(2);door.step({envKills:1,breachKills:0});a.equal(door.use({},()=>n++),false);
  door.step({envKills:1,breachKills:1});a.ok(door.use({},()=>n++));a.equal(n,2);
  const p=new Player();p.reset(0,0);p.cursedVulnerable=1500;p.hurt(10,'石炮塔');a.equal(p.hp,80);
  p.immunity=0;p.hurt(10,'腐蚀');a.equal(p.hp,70);
});
