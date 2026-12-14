const test = require('node:test'), assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Enemies } = require('../.test-build/gameplay/Enemies');
const { Player } = require('../.test-build/gameplay/Player');
const { StructureContactIndex } = require('../.test-build/game/StructureContactIndex');
const M = require('../.test-build/core/materials');
const W = 350, H = 140;

function encounter({ mode, breach = 'opened', atX = 46, atY = 78 }) {
  const s = new SimulationEngine(W,H), mobs = new Enemies(), p = new Player();
  p.reset(12, 15);
  if (breach !== 'none') {
    s.world.set(46,42,M.WOOD);
    s.registerWeakPoint(46,42,1,1);
    if (breach !== 'unarmed') s.markBreachSource(46,42,1);
    if (breach !== 'sealed') {
      s.world.set(46,42,M.AIR);
      assert.equal(s.isBreachKill(46,78), breach !== 'unarmed');
    }
  }
  if (breach === 'expired') s.ticks = 481;
  mobs.reset([{kind:'MIST_DAMPENER', x:atX, y:atY}], 'audit-structural-kill');
  const e = mobs.targets[0], rewards = [];
  mobs.onEnvironmentReward = (_x, _y, n) => rewards.push(n);
  if (mode === 'collapse' || mode === 'cut') {
    const contacts = new StructureContactIndex();
    contacts.prepare(mobs.targets, W, H);
    assert.equal(contacts.strike(atX,atY,9,0,1,mode), true);
  } else if (mode === 'shard') {
    for (let i = 0; i < 2; i++) assert.equal(mobs.shardContact(atX,atY,10,M.CRYSTAL), true);
  } else e.hurt(100, mode);
  assert.equal(e.dead,true);
  mobs.step(s,p); mobs.step(s,p);
  return { kills:mobs.kills, env:mobs.envKills, breach:mobs.breachKills, backdraft:mobs.backdraftKills,
    chain:mobs.physicalChainKills, reward:rewards, cause:e.fatalSource };
}

test('actual contour contact and falling shards earn one BREACH only when under a recent opened gate', () => {
  for (const mode of ['collapse','cut','shard']) {
    const out = encounter({ mode });
    assert.deepEqual([out.kills,out.env,out.breach,out.chain,out.reward],[1,1,1,0,[3]],JSON.stringify(out));
  }
  for (const options of [{breach:'sealed'},{breach:'none'},{breach:'expired'},{breach:'unarmed'},
    {atX:219},{atY:25}]) {
    const out = encounter({mode:'collapse',...options});
    assert.deepEqual([out.kills,out.env,out.breach,out.chain,out.reward],[1,1,0,1,[2]],JSON.stringify(out));
  }
});

test('an unrelated projectile, arc, backdraft or ordinary corrosion is not a BREACH impostor', () => {
  for (const [mode,breach,expected] of [
    ['SPARK_BOLT','opened',[1,0,0,0,0,[]]],
    ['环境电弧','opened',[1,1,0,0,1,[2]]],
    ['环境回燃','opened',[1,1,0,1,0,[2]]],
    ['腐蚀','none',[1,1,0,0,0,[2]]],
  ]) {
    const out = encounter({mode,breach});
    assert.deepEqual([out.kills,out.env,out.breach,out.backdraft,out.chain,out.reward],expected);
  }
});
