// Real WebGL2 render/readback with production RC modules. Windows uses installed browsers, default ANGLE only.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const cloud=process.argv.includes('--cloud');
const requireTiming=process.argv.includes('--require-gpu-timing');
const gpuTiming=requireTiming||process.argv.includes('--gpu-timing');
if(!cloud)assert.equal(process.platform,'win32','For actual D3D11 verification, run this on Windows.');
const out=process.argv.find((v,i)=>i>1&&!v.startsWith('--'))??'artifacts/rc-wall-webgl.json';
const vite=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
const rows=[];
try{
  await vite.listen();
  const address='http://127.0.0.1:'+vite.httpServer.address().port;
  for(const channel of cloud?['cloud']:['chrome','msedge']){
    const browser=await chromium.launch(cloud?{
      executablePath:process.env.CHROMIUM_PATH||undefined,
      args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
    }:{channel,headless:false});
    try{
      const page=await browser.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('console',msg=>{
        if(/0x80004005|GL_CONTEXT_LOST_KHR|Error compiling dynamic pixel executable/i.test(msg.text()))
          errors.push(msg.text());
      });
      await page.route('**/rc-wall-fixture.html',r=>r.fulfill({contentType:'text/html',body:'<title>RC optical fixture</title>'}));
      await page.goto(address+'/rc-wall-fixture.html');
      const result=await page.evaluate(async(gpuTiming)=>{
        const {RadianceCascades}=await import('/src/render/RadianceCascades.ts');
        const {QUALITY_PROFILES}=await import('/src/perf/QualityProfiles.ts');
        const w=125,h=89,canvas=document.createElement('canvas');
        canvas.width=w;canvas.height=h;document.body.append(canvas);
        const gl=canvas.getContext('webgl2',{antialias:false});
        if(!gl)throw Error('No WebGL2 context');
        let losses=0;
        canvas.addEventListener('webglcontextlost',()=>{losses++;});
        const info=gl.getExtension('WEBGL_debug_renderer_info');
        const rawRenderer=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null;
        const vao=gl.createVertexArray();gl.bindVertexArray(vao);
        const surface=gl.createTexture(),fbo=gl.createFramebuffer(),probe=new Float32Array(16*4);
        const engine=new RadianceCascades(gl,w,h), tests=[];
        function sample(profile,wallX,blocked){
          const meta=new Uint8Array(w*h*4);
          for(let y=0;y<h;y++){
            for(let x=19;x<29;x++)meta.set([255,134,52,0],4*(y*w+x));
            if(blocked)meta[4*(y*w+wallX)+3]=255;
          }
          gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,surface);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,meta);
          engine.invalidateSdf();engine.invalidateBounce();
          engine.probeScale=profile.rcScale;
          engine.reduced=profile.tier==='LOW';
          engine.multiBounceGI=profile.multiBounce;
          const rendered=engine.render(surface,-1,0);
          gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,rendered,0);
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete readback target');
          function max(x){
            gl.readPixels(x,(h>>1)-8,1,16,gl.RGBA,gl.FLOAT,probe);
            const err=gl.getError();if(err)throw Error('Readback: '+err);
            let peak=0;
            for(let i=0;i<probe.length;i+=4)peak=Math.max(peak,probe[i]);
            return peak;
          }
          return [max(wallX+1),max(wallX+12)];
        }
        for(const profile of Object.values(QUALITY_PROFILES))for(const wx of [63,64,65]){
          const open=sample(profile,wx,false),blocked=sample(profile,wx,true);
          tests.push({tier:profile.tier,scale:profile.rcScale,wallX:wx,open,blocked,work:{...engine.work}});
        }
        engine.dispose();
        // Optional hardware run: time identical complete RC rebuilds at gameplay viewport size.
        // Do not confuse these queries with CPU submission time or gameplay FPS.
        const gpu={requested:gpuTiming,supported:false,rows:[]};
        const ext=gpuTiming&&gl.getExtension('EXT_disjoint_timer_query_webgl2');
        if(ext){
          gpu.supported=true;
          const width=480,height=270, meta=new Uint8Array(width*height*4);
          for(let y=0;y<height;y++)for(let x=0;x<width;x++){
            const i=4*(y*width+x);
            if(x>35&&x<50&&y>50&&y<220)meta.set([255,140,52,0],i);
            if(x>155&&x<169&&y>25&&y<245)meta[i+3]=28;
            if(x===240)meta[i+3]=255;
          }
          gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,surface);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,meta);
          const rounds=18,warmupRounds=2;
          const lanes=Object.values(QUALITY_PROFILES).map(profile=>{
            // Separate graphs keep each tier warm and avoid putting atlas reallocations in the queries.
            const perf=new RadianceCascades(gl,width,height);
            perf.probeScale=profile.rcScale;perf.reduced=profile.tier==='LOW';
            perf.multiBounceGI=profile.multiBounce;
            return {tier:profile.tier,perf,submitted:0,samples:[]};
          });
          const pending=[];
          let disjointEvents=0;
          const observeDisjoint=()=>{if(gl.getParameter(ext.GPU_DISJOINT_EXT))disjointEvents++;};
          const frame=()=>new Promise(requestAnimationFrame);
          const render=lane=>{
            lane.perf.invalidateSdf();
            lane.perf.render(surface,-1,0.065);
          };
          const present=()=>{
            // Outside the timer query: submit the offscreen work, but never charge presentation to RC.
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.flush();
          };
          try {
            for(let i=0;i<warmupRounds;i++)for(const lane of lanes){
              render(lane);present();await frame();
            }
            gl.getParameter(ext.GPU_DISJOINT_EXT); // Ignore a disjoint during unmeasured warm-up.
            for(let i=0;i<rounds;i++)for(let j=0;j<lanes.length;j++){
              // Rotate the first tier each round; every tier sees the same clocks and slot distribution.
              const lane=lanes[(i+j)%lanes.length];
              observeDisjoint();
              const q=gl.createQuery();
              if(!q)throw Error('No timer query');
              pending.push({q,lane});
              gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
              try {render(lane);} finally {gl.endQuery(ext.TIME_ELAPSED_EXT);}
              lane.submitted++;
              present();
              await frame();
            }
            const deadline=performance.now()+4000;
            while(pending.length&&!gl.isContextLost()&&performance.now()<deadline){
              observeDisjoint();
              if(disjointEvents)break;
              for(let i=pending.length-1;i>=0;i--){
                const {q,lane}=pending[i];
                if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))continue;
                const ns=Number(gl.getQueryParameter(q,gl.QUERY_RESULT));
                if(ns>0&&Number.isFinite(ns))lane.samples.push(ns/1e6);
                gl.deleteQuery(q);pending.splice(i,1);
              }
              if(pending.length)await frame();
            }
            observeDisjoint();
            const disjoint=disjointEvents>0;
            gpu.sampling={rounds,warmupRounds,order:'interleaved-rotating',disjointEvents};
            for(const {tier,perf,submitted,samples} of lanes){
              // Disjoint is context-wide; invalidate the entire overlapping measurement window.
              if(disjoint)samples.length=0;
              samples.sort((a,b)=>a-b);
              const quantile=p=>samples[Math.ceil(samples.length*p)-1]??null;
              gpu.rows.push({tier,submitted,valid:samples.length,disjoint,disjointEvents,
                minMs:samples[0]??null,p50Ms:quantile(.5),
                p75Ms:samples.length>=10?quantile(.75):null,work:{...perf.work}});
            }
          } finally {
            for(const {q} of pending)gl.deleteQuery(q);
            for(const {perf} of lanes)perf.dispose();
          }
        }
        gl.deleteFramebuffer(fbo);gl.deleteTexture(surface);gl.deleteVertexArray(vao);
        return {rawRenderer,realContextAvailable:!gl.isContextLost(),losses,tests,gpu};
      },gpuTiming);
      if(!cloud)assert.match(result.rawRenderer??'',/direct3d11|d3d11/i,'Not tested on D3D11.');
      assert.equal(result.realContextAvailable,true);assert.equal(result.losses,0);
      assert.equal(result.tests.length,12);
      for(const row of result.tests){
        assert.ok(row.open.every(x=>x>.001),JSON.stringify(row));
        assert.deepEqual(row.blocked,[0,0],JSON.stringify(row));
      }
      const work=Object.fromEntries(result.tests.map(row=>[row.tier,row.work.traceFragments]));
      assert.ok(work.HIGH>work.BALANCED && work.BALANCED>work.LOW,JSON.stringify(work));
      assert.deepEqual(errors,[]);
      rows.push({channel,browserVersion:browser.version(),...result,errors});
    }finally{await browser.close();}
  }
  const measured=row=>row.gpu.supported&&row.gpu.rows.length===4
    &&row.gpu.rows.every(tier=>Number.isFinite(tier.p75Ms));
  const gpuTimingPassed=gpuTiming&&rows.every(measured);
  const passed=!requireTiming||gpuTimingPassed;
  const report={passed,actualWindowsD3D11:!cloud,gpuTimingPassed,rows};
  await mkdir(dirname(out),{recursive:true});
  await writeFile(out,JSON.stringify(report,null,2)+'\n');
  console.log('Linear RC wall readback passed on all four profiles.');
  if(!passed){
    console.error('Required valid GPU timer samples were unavailable; no GPU timing pass.');
    process.exitCode=2;
  }
}finally{await vite.close();}
