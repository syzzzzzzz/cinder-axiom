import { CarbonHeat } from './CarbonHeat';
import { OpticalHeatBridge } from './OpticalHeatBridge';
import type { OpticalBeam,OpticalHeatSink } from './OpticalDose';
/** Optional recovery boundary: optics failure does not disable any RC or scene capability. */
export class OpticalBenchPass {
  readonly carbon = new CarbonHeat();
  beam:OpticalBeam|null=null;
  sink:OpticalHeatSink|null=null;
  private bridge:OpticalHeatBridge|null=null;
  private failed=false;
  reset(){this.bridge?.reset();}
  release(lost=false){
    this.carbon.release(lost);
    if(!lost)this.bridge?.dispose();
    this.bridge=null;this.failed=false;
  }
  metrics(){return {state:this.failed?'unsupported':this.beam?'active':'off',pending:this.bridge?.pending??0,
    ...(this.bridge?.metrics??{
      samples:0,acceptedEnergy:0,peak:0,peakX:-1,peakY:-1,dropped:0,lastReadyLagFrames:null,
    })};}
  render(gl:WebGL2RenderingContext,w:number,h:number,meta:WebGLTexture,enabled:boolean,showTrails:boolean) {
    if(!this.beam||!enabled||this.failed){this.reset();return null;}
    try{
      this.bridge??=new OpticalHeatBridge(gl,w,h);
      this.bridge.update(meta,this.beam,this.sink,showTrails);
      return showTrails?this.bridge.trailTexture:null;
    }catch{
      this.release();this.failed=true;
      return null;
    }
  }
}
