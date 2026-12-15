const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MUSIC_LIBRARY,cueScore,cueInfo}=require('../.test-build/audio/ScoreRegistry');
const {storyCue,LandmarkListener,SecretDoorListener}=require('../.test-build/audio/StoryMusic');
const {TRACK_IDS}=require('../.test-build/audio/ScoreLibrary');
const {MusicEngine}=require('../.test-build/audio/MusicEngine');
const {mkdtempSync,readFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {execFile,spawnSync}=require('node:child_process');
const {promisify}=require('node:util');
const {audioBrowser}=require('../scripts/audio-browser.cjs');
const expected='title_astral sanctum lab_alembic puzzle_prism mines flooded_aqueduct corrosive_spores foundry_gilded '+
  'frozen_crystal crystal_cathedral landmark_mines landmark_flooded landmark_corrosive landmark_foundry '+
  'landmark_frozen landmark_crystal lore_plaque abyss_whisper void_fragments eternal_night skirmish_elite '+
  'boss_omen boss_crucible epitaph_elegy';
const zones=['MINES','FLOODED','CORROSIVE','FOUNDRY','FROZEN_VAULT','CRYSTAL_HALL'];
const variant=['mines','flooded_aqueduct','corrosive_spores','foundry_gilded','frozen_crystal','crystal_cathedral'];
const marks=['mines','flooded','corrosive','foundry','frozen','crystal'].map(k=>'landmark_'+k);
function signature(bars){
  let root;
  return JSON.stringify(bars.map(bar=>bar.map(n=>{
    if(!n)return null;
    const pitch=Math.round(12*Math.log2(n.hz/440));
    root??=pitch;
    return [pitch-root,n.length,n.accent,n.slide];
  })));
}
test('24 exact canonical OST IDs, four meters and original non-transposition-equivalent cue parts',()=>{
  assert.deepEqual(MUSIC_LIBRARY.map(c=>c.id).sort(),expected.split(' ').sort());
  const steps={'4/4':16,'3/4':12,'6/8':12,'5/4':20};
  assert.deepEqual([...new Set(MUSIC_LIBRARY.map(c=>c.meter))].sort(),Object.keys(steps).sort());
  const fresh=MUSIC_LIBRARY.filter(c=>cueScore(c.id));
  assert.equal(fresh.length,20);
  for(const c of fresh){
    const s=cueScore(c.id);
    assert.equal(s.steps,steps[c.meter]);
    assert.equal(s.melody.length,8);
    assert.ok(s.bass.length>=4);
    assert.ok([...s.melody,...s.bass].every(b=>b.length===s.steps));
    assert.notEqual(signature(s.melody.slice(0,4)),signature(s.melody.slice(4,8)),c.id);
  }
  for(const part of ['melody','bass'])assert.equal(new Set(fresh.map(c=>signature(cueScore(c.id)[part]))).size,20);
});
test('actual landmarks, real breach, plot and mode route targets are present; legacy IDs still load',()=>{
  zones.forEach((b,i)=>{
    assert.equal(storyCue(b,'biome'),variant[i]);
    for(const k of ['landmark','secret'])assert.equal(storyCue(b,k),marks[i]);
  });
  const contexts=[['portal',1,0,'MENU','title_astral'],['portal',1,0,'SANDBOX','lab_alembic'],
    ['portal',1,0,'PUZZLE','puzzle_prism'],['depth',6,0,'ROGUELIKE','abyss_whisper'],
    ['depth',7,0,'ROGUELIKE','void_fragments'],['night',1,0,'ROGUELIKE','eternal_night'],
    ['plaque',1,0,'ROGUELIKE','lore_plaque'],['sanctum',1,0,'ROGUELIKE','sanctum'],
    ['elite',1,0,'ROGUELIKE','skirmish_elite'],['death',1,0,'ROGUELIKE','epitaph_elegy'],
    ['boss',4,1,'ROGUELIKE','boss_omen'],['boss',4,2,'ROGUELIKE','boss_omen'],
    ['boss',4,3,'ROGUELIKE','boss_crucible']];
  for(const [k,d,phase,m,id] of contexts){
    assert.equal(storyCue('MINES',k,d,phase,m),id);
    assert.ok(cueInfo(id));
  }
  const r={x:30,y:20,width:10,height:14},l=new LandmarkListener(),door=new SecretDoorListener();
  assert.equal(l.sample(r,29,25),false);
  assert.equal(l.sample(r,30,25),true);
  assert.equal(l.sample(r,28,25),true);
  assert.equal(l.sample({...r},28,25),false);
  assert.equal(door.sample(r,34,24,0,()=>true),false);
  assert.equal(door.sample(r,34,24,1,(_,y)=>y<23||y>29),true);
  assert.equal(door.sample(r,500,500,4000,()=>true),true);
  assert.equal(door.sample(r,500,500,11000,()=>true),false);
  for(const id of TRACK_IDS){
    const e=new MusicEngine();e.setScene({trackId:id,mode:'ROGUELIKE'});
    assert.equal(e.snapshot().trackId,id);
    assert.equal(e.snapshot().cueId,id);
  }
});
const chrome=audioBrowser(require('playwright-core').chromium);
const ffmpeg=spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status===0;
test('native production OfflineAudioContext audits 24 cues and worst-case Boss burst without clipping',
  // Concurrent software Chromium can take over two minutes; retain every PCM/tail assertion.
  {timeout:240000,skip:!chrome||!ffmpeg},async()=>{
    const dir=mkdtempSync(join(tmpdir(),'mininoita-ost24-'));
    try{
      await promisify(execFile)(process.execPath,['scripts/verify-ost24.mjs',dir],
        {env:{...process.env,CHROMIUM_PATH:chrome},maxBuffer:1024*1024});
      const r=JSON.parse(readFileSync(join(dir,'ost24-audio-audit.json'),'utf8'));
      assert.equal(r.count,24);
      assert.ok(r.cues.every(c=>c.clippedSamples===0&&Number.isFinite(c.integratedLUFS)&&c.samplePeak4xDbTP<0));
      assert.equal(r.stress.clippedSamples,0);
      assert.ok(r.stress.stressCycles>=4&&r.stress.samplePeak4xDbTP<0);
    }finally{rmSync(dir,{recursive:true,force:true});}
  });
