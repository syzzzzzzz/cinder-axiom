import { GLPasses, type GL } from './GLPasses';

/** Owns only the scale-dependent targets. Transport metadata, output and history stay full resolution. */
export class RadianceAtlas extends GLPasses {
  readonly raw;
  readonly pong;
  readonly irradiance;
  constructor(gl:GL, readonly width:number, readonly height:number) {
    super(); this.gl=gl;
    const target=(w:number,h:number)=>this.target(w,h,gl.RGBA16F,gl.NEAREST);
    try {
      this.raw=target(width,height);
      this.pong=[target(width,height),target(width,height)];
      this.irradiance=target(width/2,height/2);
    } catch(e){ this.dispose(); throw e; }
  }
  dispose(){this.rollbackTargets(0,0);}
}
