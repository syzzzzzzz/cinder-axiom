// Diagnostic only: fresh browser process per shader, no backend overrides on Windows, exact production FBO and VAO.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const cloud=process.argv.includes('--cloud');
const option=(name)=>process.argv.find(v=>v.startsWith('--'+name+'='))?.split('=').slice(1).join('=');
const out=option('out')??'artifacts/rc-first-draw-diagnostic.json';
if(!cloud)assert.equal(process.platform,'win32','Use installed Chrome and Edge on Windows for D3D11 results.');
const baseline=option('baseline');
const before=baseline?await readFile(baseline,'utf8'):null;
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
const rows=[];
try {
  await server.listen();
  const address='http://127.0.0.1:'+server.httpServer.address().port;
  for(const channel of cloud?['cloud']:['chrome','msedge']){
    const variants=['production','matching-output','static-no-refraction','static-dda'];
    if(before)variants.unshift('rc1-trace-source');
    for(const variant of variants){
      const messages=[];
      let browser;
      try {
        browser=await chromium.launch(cloud?{
          executablePath:process.env.CHROMIUM_PATH||undefined,
          args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
        }:{channel,headless:false});
        const page=await browser.newPage();
        page.on('console',line=>{
          if (/X3067|0x80004005|GL_CONTEXT_LOST_KHR|dynamic pixel executable/i.test(line.text()))
            messages.push(line.text());
        });
        const url=address+'/rc-first-draw-fixture.html';
        await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<title>RC first draw</title>'}));
        await page.goto(url);
        const result=await page.evaluate(async({variant,before})=>{
          const {RadianceCascades}=await import('/src/render/RadianceCascades.ts');
          const w=125,h=89,canvas=document.createElement('canvas');
          canvas.width=w;canvas.height=h;document.body.append(canvas);
          const gl=canvas.getContext('webgl2',{antialias:false});
          if(!gl)throw Error('Missing WebGL2 context');
          const info=gl.getExtension('WEBGL_debug_renderer_info');
          const renderer=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null;
          let losses=0, source='', targetShader=null, traceProgram=null, captured=null, failure=null, draw=0;
          canvas.addEventListener('webglcontextlost',()=>{losses++;});
          const shaderSource=gl.shaderSource.bind(gl),attach=gl.attachShader.bind(gl);
          gl.shaderSource=(shader,raw)=>{
            if(!raw.includes('u_stepBudget'))return shaderSource(shader,raw);
            targetShader=shader;
            source=variant==='rc1-trace-source'?before:raw;
            if(variant==='matching-output'){
              source='#version 300 es\nprecision highp float;\nlayout(location=0) out vec4 outPixel;\n'
                +'void main(){outPixel=vec4(.25,.5,.75,1.);}';
            }
            if(variant==='static-no-refraction'||variant==='static-dda')
              source=source.replace('!u_skipRefraction&&inside(q,n)','false&&inside(q,n)');
            if(variant==='static-dda')source=source.replace('if(u_jfaAcceleration)','if(false)');
            shaderSource(shader,source);
          };
          gl.attachShader=(program,shader)=>{
            if(shader===targetShader)traceProgram=program;
            attach(program,shader);
          };
          const logs={shaderCompile:null,programLink:null,shaderAfterDraw:null,programAfterDraw:null};
          const compile=gl.compileShader.bind(gl),link=gl.linkProgram.bind(gl);
          gl.compileShader=shader=>{
            compile(shader);
            if(shader===targetShader)logs.shaderCompile=gl.getShaderInfoLog(shader);
          };
          gl.linkProgram=program=>{
            link(program);
            if(program===traceProgram)logs.programLink=gl.getProgramInfoLog(program);
          };
          const drawArrays=gl.drawArrays.bind(gl);
          const done={};
          gl.drawArrays=(...args)=>{
            const index=draw++;
            if(gl.getParameter(gl.CURRENT_PROGRAM)!==traceProgram||!traceProgram)return drawArrays(...args);
            const fb=gl.getParameter(gl.FRAMEBUFFER_BINDING);
            const fboStatus=gl.checkFramebufferStatus(gl.FRAMEBUFFER);
            const buffers=[gl.getParameter(gl.DRAW_BUFFER0),gl.getParameter(gl.DRAW_BUFFER1)];
            const type=gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,
              gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE);
            const redBits=gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,
              gl.FRAMEBUFFER_ATTACHMENT_RED_SIZE);
            const level=gl.getUniformLocation(traceProgram,'u_level');
            const cascade=level?gl.getUniform(traceProgram,level):null;
            const viewport=Array.from(gl.getParameter(gl.VIEWPORT));
            const priorError=gl.getError();
            drawArrays(...args);
            const drawError=gl.getError();
            // Preserve early logs even when the draw invalidates the program/context.
            logs.programAfterDraw=gl.getProgramInfoLog(traceProgram);
            logs.shaderAfterDraw=gl.getShaderInfoLog(targetShader);
            const pixels=new Float32Array(viewport[2]*viewport[3]*4);
            let peak=null, readError=null, pixel=null;
            if(!drawError){
              gl.readPixels(0,0,viewport[2],viewport[3],gl.RGBA,gl.FLOAT,pixels);
              readError=gl.getError();
              if(!readError){
                peak=0;
                for(let i=0;i<pixels.length;i+=4)peak=Math.max(peak,pixels[i]);
                pixel=Array.from(pixels.subarray(0,4));
              }
            }
            captured={index,cascade,viewport,attached:!!fb,buffers,type,redBits,fboStatus,priorError,
              drawError,readError,peak,pixel};
            throw done;
          };
          try {
            const vao=gl.createVertexArray();gl.bindVertexArray(vao);
            const meta=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,meta);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
            const texels=new Uint8Array(w*h*4);
            // Match the failing thin-wall fixture; the coarsest interval starts outside it.
            for(let y=0;y<h;y++){
              for(let x=19;x<29;x++)texels.set([255,134,52,0],4*(y*w+x));
              texels[4*(y*w+64)+3]=255;
            }
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,texels);
            new RadianceCascades(gl,w,h).render(meta,-1,0);
          }catch(e){if(e!==done)failure=String(e);}
          await new Promise(resolve=>setTimeout(resolve,160));
          const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source));
          const sha256=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
          return {renderer,captured,failure,losses,contextLost:gl.isContextLost(),sha256,logs};
        },{variant,before});
        rows.push({channel,variant,browserVersion:browser.version(),...result,messages});
      } catch(error) {
        rows.push({channel,variant,failure:String(error),messages,logs:null});
      } finally {
        await browser?.close().catch(error=>messages.push('Browser close: '+String(error)));
      }
    }
  }
} finally {await server.close();}
const passes=row=>!row.failure&&!row.contextLost&&!row.losses&&!row.messages.length&&row.captured?.index===10
  &&row.captured.fboStatus===0x8cd5&&!row.captured.priorError&&!row.captured.drawError
  &&row.captured.readError===0&&row.captured.pixel?.[3]===1&&(cloud||/direct3d11|d3d11/i.test(row.renderer??''));
const passed=rows.filter(row=>row.variant==='production'||row.variant==='matching-output').every(passes);
await mkdir(dirname(out),{recursive:true});
await writeFile(out,JSON.stringify({passed,actualWindowsD3D11:!cloud&&passed,rows},null,2)+'\n');
for (const row of rows) console.log(row.channel,row.variant,passes(row)?'draw passed':'draw failed',row.failure??row.captured);
if(!passed)process.exitCode=2;
