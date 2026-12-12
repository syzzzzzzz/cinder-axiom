/// <reference types="vite/client" />
import { GLPasses, type GL, type Program, type Target } from './GLPasses';
import { absorbFluence,compatibleFrame,type OpticalBeam,type OpticalHeatSink } from './OpticalDose';
import forward from './shaders/optical_fluence.vert?raw';
import deposit from './shaders/optical_fluence.frag?raw';
const CLEAR = new Float32Array(4);
type Slot={
  buffer:WebGLBuffer; fence:WebGLSync|null; frame:number;
  sink?:OpticalHeatSink; beam?:OpticalBeam; geometry?:Uint8Array;
};

/** Forward photon packets form a coarse absorption map independent of exposure.
 * Only already-signalled PBOs are mapped. Saturated cells under-report, never amplify energy. */
export class OpticalHeatBridge extends GLPasses {
  private readonly targetMap:Target;
  private readonly trails:Target;
  private readonly project:Program;
  private readonly bytes:Uint8Array<ArrayBuffer>;
  private readonly slots:Slot[]=[];
  private frame=0;
  private lastTick=-1;
  private lastFrame=-3;
  private trailTick=-1;
  readonly metrics={
    samples:0,acceptedEnergy:0,peak:0,peakX:-1,peakY:-1,dropped:0,lastReadyLagFrames:null as number|null,
  };
  get trailTexture(){return this.trails.texture;}
  get pending(){let n=0; for(const s of this.slots) if(s.fence) n++; return n;}
  constructor(gl:GL,width:number,height:number) {
    super();this.gl=gl;
    const vert=this.shader(gl.VERTEX_SHADER,forward,'光学通量');
    try{
      this.project=this.program(vert,deposit,'光热沉积',['u_meta'],['u_beam','u_setup','u_trails']);
      this.targetMap=this.target(Math.ceil(width/4),Math.ceil(height/4),gl.RGBA8,gl.NEAREST);
      this.trails=this.target(this.targetMap.w,this.targetMap.h,gl.RGBA8,gl.LINEAR);
      this.bytes=new Uint8Array(this.targetMap.w*this.targetMap.h*4);
      for(let i=0;i<3;i++){
        const buffer=gl.createBuffer();
        if(!buffer)throw new Error('Optical readback unavailable');
        this.slots.push({buffer,fence:null,frame:0});
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);
        gl.bufferData(gl.PIXEL_PACK_BUFFER,this.bytes.byteLength,gl.STREAM_READ);
      }
    }catch(e){this.dispose();throw e;}
    finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);gl.deleteShader(vert);}
  }
  reset(){
    for(const s of this.slots){
      if(s.fence)this.gl.deleteSync(s.fence);
      s.fence=null;s.sink=undefined;
    }
    this.lastTick=-1;this.lastFrame=-3;this.trailTick=-1;
  }
  private consume(s:Slot,sink:OpticalHeatSink){
    const g=this.gl,age=this.frame-s.frame;
    if(!s.fence||!s.sink||!s.beam||age<1)return;
    const status=g.clientWaitSync(s.fence,0,0);
    // Keep a busy buffer in the ring instead of overwriting a write the driver still owns.
    if(status===g.TIMEOUT_EXPIRED)return;
    const ready=status===g.ALREADY_SIGNALED||status===g.CONDITION_SATISFIED;
    if(ready)this.metrics.lastReadyLagFrames=age;
    if(ready&&compatibleFrame(s.sink,sink,s.geometry)){
      g.bindBuffer(g.PIXEL_PACK_BUFFER,s.buffer);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER,0,this.bytes);
      const a=absorbFluence(this.bytes,this.targetMap.w,s.beam,sink);
      this.metrics.samples++;this.metrics.acceptedEnergy+=a.energy;
      this.metrics.peak=a.peak;this.metrics.peakX=a.peakX;this.metrics.peakY=a.peakY;
    }else this.metrics.dropped++;
    g.deleteSync(s.fence);s.fence=null;s.sink=undefined;
  }
  update(meta:WebGLTexture,beam:OpticalBeam,sink:OpticalHeatSink|null,showTrails:boolean){
    const g=this.gl,t=this.targetMap,u=this.project.u;
    this.frame++;
    if(!sink&&this.lastTick>=0)this.reset();
    try{
      if(sink)for(const slot of this.slots)this.consume(slot,sink);
      const tick=sink?.tick??-2;
      const slot=sink&&this.pending===0&&(this.lastTick<0||tick-this.lastTick>=3)&&this.frame-this.lastFrame>=2
        ? this.slots.find(s=>!s.fence) : undefined;
      const drawTrail=showTrails&&(this.trailTick===-1||tick-this.trailTick>=6);
      if(!slot&&!drawTrail)return;
      g.enable(g.BLEND);g.blendEquation(g.FUNC_ADD);g.blendFunc(g.ONE,g.ONE);
      this.use(this.project,t);this.bind(0,meta);
      g.uniform4f(u.u_beam,beam.x,beam.y,beam.dx,beam.dy);
      g.uniform4f(u.u_setup,beam.aperture,3/255,t.w,t.h);
      if(slot&&sink){
        this.lastTick=tick;this.lastFrame=this.frame;
        g.clearBufferfv(g.COLOR,0,CLEAR);
        g.uniform1i(u.u_trails,0);g.drawArrays(g.POINTS,0,128);
        g.bindBuffer(g.PIXEL_PACK_BUFFER,slot.buffer);
        g.readPixels(0,0,t.w,t.h,g.RGBA,g.UNSIGNED_BYTE,0);
        slot.fence=g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE,0);
        slot.frame=this.frame;slot.sink=sink;
        if (slot.beam) Object.assign(slot.beam,beam);
        else slot.beam={...beam};
        if (slot.geometry?.length !== sink.world.mat.length) slot.geometry = new Uint8Array(sink.world.mat.length);
        slot.geometry.set(sink.world.mat);
        // Submit the map now without waiting. The prettier trail can follow it in the GPU queue.
        g.flush();
      }
      if(drawTrail){
        this.trailTick=tick;
        this.use(this.project,this.trails);g.clearBufferfv(g.COLOR,0,CLEAR);
        g.uniform1i(u.u_trails,1);g.drawArrays(g.POINTS,0,64*64);
      }
    }finally{g.disable(g.BLEND);g.bindBuffer(g.PIXEL_PACK_BUFFER,null);}
  }
  dispose(){
    this.reset();
    for(const s of this.slots)this.gl.deleteBuffer(s.buffer);
    this.slots.length=0;this.rollbackTargets(0,0);
    for(const p of this.programHandles)this.gl.deleteProgram(p);
  }
}
