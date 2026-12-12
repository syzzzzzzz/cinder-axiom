const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SCORES,humanTime}=require('../.test-build/audio/ScoreLibrary');
const {MusicEngine}=require('../.test-build/audio/MusicEngine');

test('each score answers its four-bar opening with four authored 16-step phrases',()=>{
  for(const [id,score] of Object.entries(SCORES)){
    const melody=score.parts[id==='mines'||id==='boss_crucible'?'lead':'arp'];
    assert.equal(melody.length,8);
    for(let k=0;k<4;k++){
      assert.equal(melody[k+4].length,16);
      assert.notDeepEqual(melody[k],melody[k+4]);
    }
  }
  for(let i=0;i<128;i++){
    assert.equal(humanTime(i,4),humanTime(i,4));
    assert.ok(Math.abs(humanTime(i,4))<=0.003);
  }
});

test('phase three ending uses a replacement fill; no step schedules a doubled snare',()=>{
  const m=new MusicEngine(), strikes=[];
  m.selected='boss_crucible';m.phase=3;m.layer=3;
  m.strike=(id)=>strikes.push(id);m.tone=()=>{};
  for(let s=0;s<16;s++){
    strikes.length=0;m.perform(s*.1,s,1);
    assert.ok(strikes.filter(id=>id==='Snare').length<=1);
    if(s===12)assert.ok(strikes.includes('Snare'));
    if(s===15)assert.ok(strikes.includes('LoTom'));
  }
});

test('exploration leaves space; battle adds brass, kettledrum and octave colours',()=>{
  for(const track of ['mines','frozen_crystal']){
    const m=new MusicEngine();m.selected=track;
    const parts=new Set();let hits=0;
    m.tone=(kind)=>{parts.add(kind);hits++;};m.strike=()=>{};
    const play=()=>{for(let s=0;s<16;s++)m.perform(s*.125,s,0);};
    play();assert.ok(parts.has('pad')&&parts.has('glass'));assert.ok(hits<=4);
    m.layer=3;parts.clear();play();
    assert.ok(parts.has('timpani')&&parts.has('brass')&&parts.has('bass')&&parts.has('glass'));
  }
});

test('P3 prebooks one music-only 104ms breath ending exactly at the lifted downbeat',()=>{
  const m=new MusicEngine(), windows=[];
  m.selected=m.desired='boss_crucible';m.phase=2;m.desiredPhase=3;m.bpm=144;
  m.scheduleBreath=(cutAt,resumeAt)=>windows.push([cutAt,resumeAt]);
  const roll=2,end=roll+240/144;
  m.boundary(roll);
  assert.deepEqual(windows,[[end-0.104,end]]);
  m.boundary(end);
  assert.equal(m.tempo,150);assert.equal(m.snapshot().transposeSemitones,1);
  assert.equal(windows.length,1);
});
