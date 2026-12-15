const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bossIntro}=require('../.test-build/lore/BossIntroScripts');
const {endingRecord,endingScript}=require('../.test-build/lore/EndingScripts');
const {en}=require('../.test-build/i18n/Dialogue.en');
const {zh}=require('../.test-build/i18n/Dialogue.zh');
const {newStory,stories}=require('../.test-build/gameplay/events/MultiActChains');
test('every intro and epilogue has matching keys, voices and resolved bilingual fields',()=>{
  for(const field of Object.keys(zh)) assert.deepEqual(Object.keys(en[field]),Object.keys(zh[field]));
  const ids=Object.keys(zh.bosses);
  assert.equal(ids.length,5);
  for(const id of ids) {
    const scene=bossIntro(id,7,true),translated=bossIntro(id,7,false);
    assert.deepEqual(scene.lines.map(s=>s.voice),translated.lines.map(s=>s.voice));
    assert.ok(scene.lines.length>=2 && scene.heading && translated.heading && scene.hint && translated.hint);
  }
  const data={run:{floor:7,kills:9,envKills:8,expedition:{chassis:{rail:8,jet:3},chains:[]}},
    runKillKinds:{backdraft:1,chain:1,breach:6}};
  const alone=endingRecord(data);
  assert.equal(alone.witness,0);
  data.run.expedition.chains=stories.map(id=>({...newStory(id),ally:true,power:true,act:4}));
  const group=endingRecord(data);
  assert.equal(group.witness,3);
  assert.equal(group.frame,'rail');
  assert.equal(group.way,0);
  assert.equal(Object.keys(zh.endings).length,3);
  for(const id of Object.keys(zh.endings))for(const rec of [alone,group]) {
    const scripts=[true,false].map(lang=>endingScript(id,rec,lang).lines);
    assert.equal(scripts[0].length,id==='ending_true_axiom'?5:4);
    assert.deepEqual(scripts[0].map(s=>s.voice),scripts[1].map(s=>s.voice));
    for(const line of scripts.flat()) {
      assert.ok(line.text && line.name);
      assert.doesNotMatch(line.text,/undefined|null|[{}]/);
    }
    assert.match(scripts[0].map(s=>s.text).join(' '),/rail.*rockfalls/);
  }
});
