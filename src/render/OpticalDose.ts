import { measureHeating } from './OpticalDiscovery';
import { emitDiscovery } from '../progression/DiscoverySignals';
import type { SimulationEngine } from '../core/SimulationEngine';
import { lightAbsorption, meta } from '../core/materials';

/** Game-only source: x/y and aperture in viewport pixels. Power is energy per concentrated packet. */
export type OpticalBeam = { x:number; y:number; dx:number; dy:number; aperture:number; power:number };
export type OpticalHeatSink = ReturnType<typeof createOpticalSink>;
export function createOpticalSink(sim:SimulationEngine,x:number,y:number,epoch:number) {
  return {
    world:sim.world,x,y,epoch,tick:sim.ticks,
    measure(i:number, before:number, q:number){ measureHeating(sim,i,before,q); },
    deposit(px:number,py:number,q:number) {
      const i=py*sim.world.width+px;
      if(px<0||py<0||px>=sim.world.width||py>=sim.world.height)return 0;
      const material=sim.world.mat[i], opacity=meta(material)>>>24;
      // Same receiver classes as optical_fluence.vert. A coarse-cell centroid can land in air.
      if(opacity!==75&&opacity<=200)return 0;
      return sim.thermal.depositEnergy(px,py,q*lightAbsorption[material]);
    },
  };
}
export function compatibleFrame(a:OpticalHeatSink,b:OpticalHeatSink,submitted?:Uint8Array) {
  if(a.world!==b.world||a.epoch!==b.epoch||a.x!==b.x||a.y!==b.y||b.tick<a.tick)return false;
  if(!submitted)return b.tick-a.tick<=15;
  // A delayed result must still describe the exact same optical geometry.
  if(b.tick-a.tick>120||submitted.length!==b.world.mat.length)return false;
  const current=b.world.mat;
  for(let i=0;i<submitted.length;i++)if(submitted[i]!==current[i])return false;
  return true;
}
/** Pixel weights are totals and first moments, not screen brightness (which includes ambient and bloom). */
export function absorbFluence(data:Uint8Array,w:number,beam:OpticalBeam,sink:OpticalHeatSink) {
  let energy=0,peak=0,peakX=-1,peakY=-1;
  const unfocused=128*4/(2*beam.aperture);
  for(let i=0;i<data.length;i+=4) {
    const total=data[i];
    if(!total)continue;
    const packets=total/3, cell=i/4;
    const x=sink.x+(cell%w)*4+Math.max(0,Math.min(3,Math.floor(4*data[i+1]/total)));
    const y=sink.y+Math.floor(cell/w)*4+Math.max(0,Math.min(3,Math.floor(4*data[i+2]/total)));
    if(packets>peak){peak=packets;peakX=x;peakY=y;}
    // Resolve only the caustic excess; unfocused incident power is below the game's heating floor.
    const k=y*sink.world.width+x, wld=sink.world, bent=data[i+3];
    if(bent>0) emitDiscovery(wld,'L10',x,y);
    let q=0;
    if((meta(wld.mat[k])>>>24)===75) q=beam.power*packets;
    else if(packets>unfocused*1.45) q=beam.power*(packets-unfocused*1.45);
    if(q>0){
      const before=wld.temp[k]+wld.tempFraction[k], admitted=sink.deposit(x,y,q);
      energy+=admitted;
      if(bent*2>=total && packets>unfocused*1.45) sink.measure(k,before,admitted);
    }
  }
  return {energy,peak,peakX,peakY};
}
