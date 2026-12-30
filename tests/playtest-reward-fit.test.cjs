const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { ascensionFit } = require('../.test-build/gameplay/AscensionFit');
const { stepAscension, takeAscension } = require('../.test-build/gameplay/Ascension');
const { onKill } = require('../.test-build/gameplay/AscensionPowers');
const { BASE_RIG, rigWand } = require('../.test-build/gameplay/ModularWeapons');
const { wand } = require('../.test-build/gameplay/WandCatalog');
const { rollElite } = require('../.test-build/gameplay/EliteTraits');
const { captureDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { encodeDungeonFrame } = require('../.test-build/game/DungeonFrameEncoding');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { execFileSync } = require('node:child_process');
const { join, resolve } = require('node:path');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const M = require('../.test-build/core/materials');

function lab() {
  const d = new DungeonLab(new SimulationEngine(), new WizardLab());
  d.start('REWARD-FIT');
  return d;
}
function chill(d) {
  const w = d.wizard.wands;
  w.startAbyssKit();
  w.slots.push(wand('冻流', 'NONE', 'CRYO_JET', 10, 20, 100, 20, 0, 3));
  w.select(2);
  d.bindCombatNotifications();
  return w;
}
function choose(d) {
  d.run.ascension.charge = 5;
  stepAscension(d);
  assert.equal(d.run.state, 'ascend');
  const offers = d.run.ascension.offers;
  assert.equal(new Set(offers).size, 3);
  return offers;
}

test('cryogenic spray gets an applicable upgrade: kill -> immediately ready -> next real cast of 14 droplets', () => {
  const d = lab(), w = chill(d), selected = w.slots[w.selected];
  const fire = () => w.step(d.sim, 60, 40, 120, 40, true);
  fire();
  assert.deepEqual([w.casts,w.shots], [1,14]);
  const enemy = d.enemies.targets[0];
  onKill(d, enemy);
  fire();
  assert.equal(w.casts, 1, 'without the upgrade a kill does not clear recovery');
  const offers = choose(d);
  assert.equal(offers[0], 'siphon');
  assert.deepEqual(ascensionFit('double', w.slots, w.selected), { scope:'other', slot:1 });
  assert.ok(takeAscension(d, 0));
  selected.mana = 0;
  onKill(d, enemy);
  assert.deepEqual([selected.cooldown,selected.mana], [0,selected.manaMax]);
  fire();
  assert.deepEqual([w.casts,w.shots], [2,28]);
});

test('a paid spark program cannot claim bolt perks, and an unfinished spare rig cannot qualify', () => {
  const d = lab(), w = d.wizard.wands;
  w.startRigKit();
  w.slots.push(wand('学徒编程杖', 'NONE', 'SPARK_BOLT', 7, 22, 90, 33, 0, 5));
  assert.ok(w.installProgram(2, ['ON_TIMER','FIREBALL','MULTI','EMBER_SEED']));
  w.select(2);
  assert.deepEqual(ascensionFit('double',w.slots,2), { scope:'other',slot:1 });
  assert.equal(ascensionFit('double',[w.slots[1]],0).scope, 'future');
  assert.equal(ascensionFit('siphon',[w.slots[2]],0).scope, 'future');
  assert.equal(choose(d)[0], 'pyre');
  assert.ok(takeAscension(d, 0));
  const count = d.sim.explosions.count;
  onKill(d, { x:60, y:40, width:8, height:6 });
  assert.ok(d.sim.explosions.count > count, 'a selected universal perk runs even with a paid program held');
  assert.equal(ascensionFit('siphon',[rigWand({...BASE_RIG,CHASSIS:'prism'})],0).scope, 'held');
  const base = w.slots[0];
  assert.equal(ascensionFit('rapid',[{...base, manaMax:1}],0).scope, 'future');
});

test('production mine: oil tutorial stays; unopened pack survives; external heat still earns 2×', () => {
  const sim = new SimulationEngine(), wizard = new WizardLab();
  const d = new DungeonLab(sim, wizard, generateMacroTower, generateBossCathedral);
  d.start('R1X79C-19LDXOV', {large:true}); d.run.chooseKit(wizard.wands,'oil');
  const pack = n => d.enemies.audioTargets.filter(e => e.encounter === n);
  assert.deepEqual(pack(0).map(e => e.kind), ['OIL_SLIME','OIL_SLIME','POWDER_BEETLE']);
  assert.deepEqual(pack(1).map(e => e.kind), ['POWDER_BEETLE','rock_shell_carrier','OIL_SLIME']);
  const elite = pack(2).find(e => e.elite);
  assert.equal(elite.kind, 'rock_shell_carrier');
  assert.notEqual(elite.trait, '自燃体');
  const g = new GameStructures(sim), wake = new DungeonActorWake(), p = wizard.player;
  g.bind(true);
  const step = () => {
    d.updateWindow(); wake.begin(sim.world);
    for (const e of d.enemies.audioTargets) if (!e.dead) wake.enter(e,sim.world.chunks);
    wake.enter(p,sim.world.chunks); wake.end(); sim.step(); g.step(p,d.enemies.audioTargets); d.step();
  };
  for (let i = 0; i < 90; i++) step();
  assert.deepEqual([sim.ticks,wizard.wands.casts,d.run.state,d.run.kills,d.run.ascension.earned],
    [90,0,'playing',0,0]);
  assert.equal(pack(2).length, 3);
  assert.ok(!d.tower.encounters.some(c => c.cleared));
  // Positive control: introduce an EXTERNAL fire parcel; no damage injection, no distance-based denial.
  sim.world.set(Math.floor(elite.x + elite.width/2), Math.floor(elite.y + elite.height/2), M.FIRE);
  d.step();
  assert.equal(elite.fatalSource, '环境热裂');
  assert.ok(d.run.envKills >= 1);
  assert.ok(d.run.ascension.orbs.some(o => o.value === 2));
});

test('seeded elite emitters cannot trigger their own innate rupture on either affix slot', () => {
  for (let seed = 0; seed < 128; seed++) {
    for (const k of ['rock_shell_carrier','marsh_gas_cyst','alkaline_spore_sac','crucible_solderer','cryo_oil_leech']) {
      const pair = Object.values(rollElite(898,502,3,seed,k));
      assert.equal(new Set(pair).size, 2);
      assert.ok(!pair.includes('自燃体'));
      if (k === 'marsh_gas_cyst') assert.ok(!pair.includes('导电体'));
    }
  }
});

test('cold PHS3 choices keep their order, grant once and reject malformed offers', async () => {
  const d = lab(); chill(d);
  const offers = [...choose(d)];
  const g = new GameStructures(d.sim), lore = new LoreDirector();
  g.bind(true); lore.startRun(d.run.seed);
  const input = { dungeon:d, structures:g, actorWake:new DungeonActorWake(), lore:lore.checkpoint(), options:{},
    discoveries:[], paused:true, requestedIgnition:false };
  const frame = captureDungeonFrame(input);
  const good = await encodeDungeonFrame(frame);
  const dir = mkdtempSync(join(tmpdir(), 'axiom-offer-'));
  try {
    const path = join(dir,'choice.phs3'); writeFileSync(path,good);
    const out = execFileSync(process.execPath, [resolve('scripts/cold-reward-choice.cjs'), path], {encoding:'utf8'});
    const cold = JSON.parse(out);
    assert.deepEqual(cold.offers, offers);
    assert.equal(cold.slot, 2);
    assert.equal(cold.state, 'ascend');
    assert.deepEqual(cold.after, { state:'playing', charge:0, level:1, owned:['siphon'], duplicate:false });
    // Re-encode a checksum-valid but semantically unknown card, not merely a truncated binary.
    const raw = new TextDecoder().decode(frame.graph.descriptor);
    assert.ok(raw.includes('"siphon"'));
    const descriptor = new TextEncoder().encode(raw.replaceAll('"siphon"','"broken"'));
    const bad = await encodeDungeonFrame({...frame, graph:{...frame.graph,descriptor}});
    await assert.rejects(() => restoreDungeonFrame(bad), /invalid live run/);
    d.run.ascension.offers[1] = offers[0];
    assert.throws(() => captureDungeonFrame(input), /live dungeon required/);
    assert.equal(execFileSync(process.execPath, [resolve('scripts/cold-reward-choice.cjs'), path],
      {encoding:'utf8'}), out);
    console.log('cold-reward-choice', out.trim());
  } finally { rmSync(dir, {recursive:true,force:true}); }
});
