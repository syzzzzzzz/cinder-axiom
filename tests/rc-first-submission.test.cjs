const {test}=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs');
const {RcRecoveryDelay,RcSubmissionError}=require('../.test-build/render/RcCompatibility');
const {createRadianceLayout}=require('../.test-build/render/RadianceLayout');

test('RC defers recovery through two frames and a real context event can cancel the deferred rebuild',t=>{
  const pending=new Map();
  let id=0,count=0;
  const request=globalThis.requestAnimationFrame,cancel=globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame=cb=>{pending.set(++id,cb);return id;};
  globalThis.cancelAnimationFrame=key=>{pending.delete(key);};
  t.after(()=>{
    if(request===undefined)delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame=request;
    if(cancel===undefined)delete globalThis.cancelAnimationFrame;
    else globalThis.cancelAnimationFrame=cancel;
  });
  const advance=()=>{
    for(const [key,cb] of [...pending]){
      pending.delete(key);cb();
    }
  };
  const delay=new RcRecoveryDelay();
  delay.wait(()=>count++);
  advance();
  a.equal(count,0);
  delay.cancel();
  advance();
  a.equal(count,0);
  delay.wait(()=>count++);
  advance();
  advance();
  advance();
  a.equal(count,1);
  a.equal(new RcSubmissionError(0x502).glCode,0x502);
});

test('RC trace static ceiling covers the actual longest interval, including reduced-quality start at zero',()=>{
  const code=fs.readFileSync('src/render/shaders/rc_trace.frag','utf8');
  const limit=Number(code.match(/MAX_STEPS\s*=\s*(\d+)/)?.[1]);
  const {levels}=createRadianceLayout(480,270);
  const candidates=levels.map(level=>level.tMax-level.tMin);
  candidates.push(levels[1].tMax,levels[0].tMax);
  a.equal(limit,2*Math.max(...candidates)+4);
  a.match(code,/if\(i==budget\)T=0\./);
});
