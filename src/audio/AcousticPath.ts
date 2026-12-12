import { properties } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import { positionalPan } from './SfxDynamics';

export interface FieldMix {pan:number; dry:number; wet:number; hz:number}
const clip=(v:number,limit:number)=>Math.min(limit-1,Math.max(0,Math.floor(v)));
export function wallDepth(world:GridWorld|null,x:number,y:number,tx:number,ty:number){
  if(!world || !Number.isFinite(x+y+tx+ty))return 0;
  x=clip(x,world.width);y=clip(y,world.height);tx=clip(tx,world.width);ty=clip(ty,world.height);
  const dx=Math.abs(tx-x),dy=-Math.abs(ty-y),sx=x<tx?1:-1,sy=y<ty?1:-1;
  let err=dx+dy,depth=0;
  while(x!==tx||y!==ty){
    const e=err*2;
    if(e>=dy){err+=dy;x+=sx;}
    if(e<=dx){err+=dx;y+=sy;}
    if(x===tx&&y===ty)break;
    if(properties[world.mat[y*world.width+x]].loadBearing && ++depth===6)break;
  }
  return depth;
}
export class AcousticPath {
  world:GridWorld|null=null;
  x=0;y=0;width=480;
  private readonly mix:FieldMix={pan:0,dry:1,wet:0,hz:17500};
  sample(x=this.x,y=this.y){
    const r=Math.hypot(x-this.x,y-this.y)/this.width;
    const depth=wallDepth(this.world,this.x,this.y,x,y);
    const m=this.mix;
    m.pan=positionalPan(x,this.x,this.width);
    m.dry=.75/(1+3*r*r)*.84**depth;
    m.wet=(.13+.29*Math.min(1,r))/(1+.9*r*r)*.90**depth;
    m.hz=17500/(1+2*r)*.65**depth;
    return m;
  }
}
export class SpatialVoice {
  readonly pan:StereoPannerNode;readonly low:BiquadFilterNode;
  readonly dry:GainNode;readonly wet:GainNode;
  constructor(c:BaseAudioContext,input:AudioNode,dryBus:AudioNode,wetBus?:AudioNode|null){
    this.pan=c.createStereoPanner();this.low=c.createBiquadFilter();
    this.low.type='lowpass';this.low.Q.value=.707;
    this.dry=c.createGain();this.wet=c.createGain();
    input.connect(this.low);this.low.connect(this.pan);this.pan.connect(this.dry);this.dry.connect(dryBus);
    if(wetBus){this.pan.connect(this.wet);this.wet.connect(wetBus);}
  }
  apply(m:FieldMix,t:number,level=1,jitter=1,smooth=false){
    this.set(this.pan.pan,m.pan,t,smooth);this.set(this.dry.gain,m.dry*level,t,smooth);
    this.set(this.wet.gain,m.wet*level,t,smooth);
    this.set(this.low.frequency,Math.min(this.low.context.sampleRate*.47,m.hz*jitter),t,smooth);
  }
  private set(p:AudioParam,v:number,t:number,smooth:boolean){
    if(smooth)p.setTargetAtTime(v,t,.04);else p.value=v;
  }
  disconnect(){this.low.disconnect();this.pan.disconnect();this.dry.disconnect();this.wet.disconnect();}
}
