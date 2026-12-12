const test = require('node:test');
const assert = require('node:assert/strict');
const { Wands } = require('../.test-build/gameplay/Wands');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
function setup(id) {
  const s = new SimulationEngine(150, 100), w = new Wands(), r = new RoguelikeRun();
  s.world.mat.fill(M.AIR);
  r.start('real-costs');
  r.chooseKit(w, id);
  return { s, w, r };
}
const target = (x, wet = 0) => ({
  x, y: 26, width: 5, height: 12, wet, damage: 0, vx: 0, vy: 0,
  hurt(n) { this.damage += n; },
});
test('distinct starting pairs are editable only in shrine with unlocked chain parts', () => {
  for (const id of ['oil', 'storm']) {
    const { w, r } = setup(id);
    assert.equal(w.slots.length, 2);
    for (const [i, a] of w.slots.entries()) {
      assert(r.modifiers.includes(a.modifier) && r.projectiles.includes(a.projectile));
      assert(r.amplifiers.includes(a.amplifier));
      assert(!r.equip(w, i, a.modifier, a.projectile, a.amplifier));
      r.state = 'rest';
      assert(r.equip(w, i, a.modifier, a.projectile, a.amplifier));
      assert(!r.equip(w, i, a.modifier, a.projectile, 'BLOOD'));
      r.state = 'playing';
    }
    w.select(2); assert.equal(w.selected, 0);
  }
});
test('oil primer expands terrain blast only after prep; overload emits real heat and sparks', () => {
  const fire = (oil) => {
    const {w,s} = setup('oil');
    w.select(1);
    for (let y=0; y<90; y++) s.world.set(45,y,M.STONE);
    if (oil) s.world.set(44,31,M.OIL);
    const radii = [], explode = s.explodeFromSpell.bind(s);
    s.explodeFromSpell = (x,y,r,p) => { radii.push(r); return explode(x,y,r,p); };
    for (let t=0;t<14;t++) w.step(s,20,30,70,30,t===0);
    assert(s.world.temp[28*150 +20]>60); assert(s.world.mat.includes(M.FIRE));
    return radii[0];
  };
  assert.equal(fire(false),5); assert.equal(fire(true),14);
});
test('wet target gains combo damage; recoil pushes shooter and victim in opposite directions', () => {
  function cast(wet) {
    const {w,s}=setup('storm'); const t=target(45,wet);
    w.owner={vx:0,vy:0}; w.select(1); w.step(s,20,30,75,30,true,t);
    assert(w.owner.vx<0 && t.vx>0);
    return t.damage;
  }
  assert(cast(65)>cast(0)*3);
});
test('focus doubles mana, pierces two targets; smoke exhausts its range; blood halves recharge', () => {
  function cast(smoke) {
    const {w,s}=setup('storm'); w.select(1); const slot=w.slots[1];
    const base=w.manaCost(); w.setAmplifier(1,'FOCUS'); assert.equal(w.manaCost(),base*2);
    const a=target(52),b=target(92);
    if (smoke) for(let x=23;x<45;x++) s.world.set(x,30,M.SMOKE);
    w.step(s,20,30,120,30,true,[a,b]);
    w.setAmplifier(1,'BLOOD'); slot.cooldown=0; slot.remaining=1;
    w.step(s,20,30,120,30,true);
    assert.equal(slot.cooldown,slot.castDelay+Math.ceil(slot.rechargeTime/2));
    return [a.damage,b.damage];
  }
  assert(cast(false).every(n=>n>0)); assert.deepEqual(cast(true),[0,0]);
});
test('blood pact is a physical defensive cost: identical acid bath deals twice the damage', () => {
  const { WizardLab } = require('../.test-build/gameplay/WizardLab');
  const expose = (amp) => {
    const {s}=setup('storm'), lab=new WizardLab(), player=lab.player;
    lab.wands.startRunKit('storm'); lab.wands.setAmplifier(0,amp);
    player.reset(30,35);
    for(let y=20;y<80;y++) for(let x=20;x<55;x++) s.world.set(x,y,M.ACID);
    for(let x=15;x<60;x++) s.world.set(x,65,M.STONE);
    for(let tick=0;tick<31;tick++) lab.step(s,[]);
    return 100-player.hp;
  };
  assert(expose('BALANCED')>0);
  assert.equal(expose('BLOOD'),2*expose('BALANCED'));
});
test('crystal-hall optics reflect player beams into targets behind the shooter', () => {
  const fire = (reflect) => {
    const {w,s}=setup('storm'), t=target(12);
    s.world.crystalOptics=reflect; s.world.set(36,30,M.CRYSTAL);
    w.select(1); w.step(s,24,30,110,30,true,t);
    return t.damage;
  };
  assert.equal(fire(false),0); assert(fire(true)>0);
});
test('mining beam transmits a crystal-hall slab, while regular crystal remains a barrier', () => {
  function cast(lens) {
    const {s,w}=setup('oil'), t=target(52); s.world.crystalOptics=lens;
    w.configure(0,'NONE','MINING_LASER');
    for(let x=30;x<38;x++) for(let y=20;y<40;y++) s.world.set(x,y,M.CRYSTAL);
    w.step(s,20,30,82,30,true,t);
    assert.equal(s.world.mat[30*150+30],M.CRYSTAL);
    return t.damage;
  }
  assert.equal(cast(false),0); assert(cast(true)>0);
});
