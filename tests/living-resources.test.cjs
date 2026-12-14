const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { Player } = require('../.test-build/gameplay/Player');
const { WOUND_TICKS, validLivingResources } = require('../.test-build/gameplay/LivingResources');
const { environmentVitality, chestVitality, forgeVitality } = require('../.test-build/gameplay/DungeonResourceRewards');
const idle = { left: false, right: false, thrust: false };

function scene() {
  const s = new SimulationEngine();
  s.resize(80, 64);
  for (let x = 0; x < 80; x++) s.world.set(x, 36, M.STONE);
  const p = new Player();
  p.reset(26, 24);
  p.rogueFairness = true;
  return { s, p };
}
function ticks(s, p, n) { for (let i = 0; i < n; i++) p.step(s, idle); }
function cover(s, m) {
  for (let y = 22; y < 36; y++) for (let x = 26; x <= 31; x++) s.world.set(x, y, m);
}

test('starter crystal, shrine forge and collected vault relic raise the cap and grant temporary shell', () => {
  const { s, p } = scene(), notifications = [], chest = { x: 34, y: 24 };
  const dungeon = { run: { floor: 1 }, wizard: { player:p }, juice: { notify: n => notifications.push(n) } };
  chestVitality(dungeon, chest, true);
  chestVitality(dungeon, chest, false);
  assert.equal(p.maxHp, 106);
  forgeVitality(p, true);
  assert.equal(p.maxHp, 114);
  dungeon.tower = { vault:{ open: true, reward: chest } };
  chestVitality(dungeon, chest, false);
  assert.equal(p.hp, 128); assert.equal(p.maxHp, 128);
  assert.equal(p.resources.shell, 24);
  assert.ok(p.hurt(20, '落石'));
  assert.equal(p.hp, 124); assert.equal(p.resources.shell, 8);
  ticks(s, p, 660);
  assert.equal(p.resources.shell, 0);
  assert.equal(p.maxHp, 128);
  assert.equal(notifications.length, 2);
});

test('entering real water restores some pending injury and forms temporary fire film', () => {
  const { s, p } = scene();
  p.hurt(20, '石炮塔');
  assert.equal(p.hp, 80); assert.equal(p.resources.wound, 9);
  cover(s, M.WATER);
  ticks(s,p,1);
  assert.ok(p.hp > 80 && p.hp < 89); assert.equal(p.resources.film, 10);
  ticks(s,p,3);
  assert.ok(p.hp < 89, 'water entry does not repeatedly heal the same burn');
  cover(s, M.AIR); ticks(s,p,18);
  const hp = p.hp;
  p.hurt(10, '火焰');
  assert.ok(p.hp > hp - 5);
});

test('two damage windows expire separately, environment kill returns momentum and rescues pending loss', () => {
  const { s, p } = scene();
  p.hurt(20, '落石');
  ticks(s,p,100);
  p.hurt(10, '落石');
  assert.equal(p.resources.wound, 13.5);
  ticks(s,p,WOUND_TICKS-100);
  assert.equal(p.resources.wound, 4.5);
  p.resources.pressure = 0;
  environmentVitality({ wizard:{player:p}, run:{perks:{lifesteal:false}} }, 1);
  assert.equal(p.hp, 72.25);
  assert.equal(p.resources.pressure, 14);
  ticks(s,p,100);
  assert.equal(p.resources.wound, 0);
  assert.equal(p.salvageWound(1), 0);
  assert.ok(validLivingResources(p.resources));
});

test('low oxygen, smoke and submersion limit stamina; ventilation and steam recharge separate stores', () => {
  const air = scene(), starved = scene(), smoke = scene(), water = scene(), steam = scene();
  for (const { p } of [air, starved, smoke, water, steam]) { p.stamina = 0; p.resources.pressure = 0; }
  starved.s.atmosphere.oxygen.fill(.2);
  cover(smoke.s,M.SMOKE); cover(water.s,M.WATER); cover(steam.s,M.STEAM);
  for (const { s, p } of [air, starved, smoke, water, steam]) ticks(s,p,1);
  assert.ok(starved.p.stamina < air.p.stamina * .25);
  assert.ok(smoke.p.stamina < air.p.stamina * .4);
  assert.ok(water.p.stamina < air.p.stamina * .15);
  assert.ok(steam.p.resources.pressure > 3 * air.p.resources.pressure);
  starved.s.atmosphere.oxygen.fill(1);
  const before = starved.p.stamina;
  ticks(starved.s,starved.p,1);
  assert.equal(starved.p.stamina-before,air.p.stamina);
});

test('well timed roll blocks the hit and refunds chase momentum at most once', () => {
  const { p } = scene(); p.resources.pressure = 0;
  assert.ok(p.triggerRoll());
  assert.equal(p.hurt(15,'石炮塔'),false);
  assert.equal(p.resources.pressure,16);
  p.hurt(15,'石炮塔');
  assert.equal(p.resources.pressure,16);
  assert.equal(p.hp,100);
});
