const test=require('node:test'),a=require('node:assert/strict');
const {GridWorld}=require('../.test-build/core/GridWorld');
const {puzzleBackdrop}=require('../.test-build/puzzle/Blueprint');
const {finishAtelier}=require('../.test-build/puzzle/Atelier');
const levels=[12,34,56,78].flatMap(pair=>require('../.test-build/puzzle/Levels'+pair)['LEVELS_'+pair]);
test('all eight themed atelier passes only paint; geometry, temperatures, electrical state and sensors stay intact',()=>{
 const distinct=new Set();
 for(const level of levels){
  const w=new GridWorld();puzzleBackdrop(w,level.id);const setup=level.build(w);
  const keys=['mat','temp','life','flags','burn','charge','lightMetaRGBA'];
  const before=keys.map(k=>w[k].slice()),s=structuredClone(setup);
  finishAtelier(w,level.id,setup);for(let i=0;i<keys.length;i++)a.deepEqual(w[keys[i]],before[i]);a.deepEqual(setup,s);
  const wing=w.bgColorRGBA.slice(120*w.width,121*w.width);distinct.add(wing.join(':'));a.ok(new Set(w.bgColorRGBA).size>50);
 }
 a.equal(distinct.size,8);
});
