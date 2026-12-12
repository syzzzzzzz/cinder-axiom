import { materialChangeKinds as materialSoundKeys, materialChangePoints as materialAudioPoints }
  from '../core/MaterialChanges';

export { materialSoundKeys, materialAudioPoints };
type Key = typeof materialSoundKeys[number];
interface Source { materialAudio:Record<Key,number>;materialPoints:ReturnType<typeof materialAudioPoints> }
interface Frame {
  materialPoints?:ReturnType<typeof materialAudioPoints>;
  iceMeltCount?:number;iceBreakCount?:number;crystalBreakCount?:number;woodBreakCount?:number;
}
const counts=['iceMeltCount','iceBreakCount','crystalBreakCount','woodBreakCount'] as const;
export class MaterialAudioFrame {
  private source?:Source;
  private previous=new Float64Array(4);
  sample(sim:Source,frame:Frame){
    if(this.source!==sim){this.source=sim;this.previous.fill(0);}
    const points=frame.materialPoints??(frame.materialPoints=materialAudioPoints());
    for(let i=0;i<materialSoundKeys.length;i++){
      const k=materialSoundKeys[i],dst=counts[i],total=sim.materialAudio[k],prev=this.previous[i];
      this.previous[i]=total;
      const delta=total>=prev?total-prev:total;
      if(delta===0)continue;
      frame[dst]=(frame[dst]??0)+delta;
      points[k].x=sim.materialPoints[k].x;points[k].y=sim.materialPoints[k].y;
    }
  }
}
