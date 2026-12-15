import * as M from '../../core/materials';
import type { EventSite } from './RandomEventRegistry';

export const expandedWeights = {
  steam_turbine_cache: 5, siphon_oil_cistern: 4, cryo_seal_vault: 4,
  prism_beam_lock: 4, resonance_bell_shrine: 5, smoke_sensor_trap: 3,
  counterweight_bridge: 4, fragile_stalactite_nest: 3, blast_furnace_sluice: 4,
  eddy_brake_pendulum: 4, thermite_weld_safe: 3, acid_etch_circuit: 5,
  thermal_overclock_bench: 3, vacuum_pressure_bet: 3, alchemist_blood_distiller: 4,
} as const;

const affinity: Record<string,string[]> = {
  FLOODED:['steam_turbine_cache','acid_etch_circuit','counterweight_bridge'],
  FROZEN_VAULT:['cryo_seal_vault','fragile_stalactite_nest','vacuum_pressure_bet'],
  FOUNDRY:['blast_furnace_sluice','thermite_weld_safe','thermal_overclock_bench'],
  MINES:['resonance_bell_shrine','eddy_brake_pendulum','siphon_oil_cistern'],
  CRYSTAL_HALL:['prism_beam_lock','smoke_sensor_trap'],
  CORROSIVE:['alchemist_blood_distiller','acid_etch_circuit'],
};
export const eventAffinity=(biome:string,id:string)=>affinity[biome]?.includes(id)?2:1;
export const expanded=(q:EventSite)=>Object.hasOwn(expandedWeights,q.id);
type Bar=(l:number,r:number,b:number,t:number,m:number)=>void;
export function mountExpanded(q:EventSite,bar:Bar) {
  const cup=(h:number)=>{for(const i of [-8,8]) bar(i,i,2,h,M.CERAMIC);};
  switch(q.id){
    case 'steam_turbine_cache': cup(9);bar(-7,7,2,2,M.COPPER);break;
    case 'siphon_oil_cistern':
      cup(10);bar(-7,0,5,5,M.CERAMIC);bar(0,0,6,10,M.GLASS);bar(-7,-1,6,9,M.OIL);break;
    case 'cryo_seal_vault':bar(-2,2,2,10,M.METAL);break;
    case 'prism_beam_lock':for(const i of [-5,5]) bar(i-1,i+1,2,5,M.GLASS);break;
    case 'resonance_bell_shrine':bar(-4,4,2,4,M.COPPER);break;
    case 'smoke_sensor_trap':cup(10);break;
    case 'counterweight_bridge':cup(7);bar(9,11,2,10,M.METAL);break;
    case 'fragile_stalactite_nest':cup(5);bar(-7,7,2,3,M.ACID);bar(-1,1,11,16,M.ROCK);break;
    case 'blast_furnace_sluice':cup(7);bar(-7,-5,2,4,M.WOOD);bar(5,7,2,6,M.STONE);break;
    case 'eddy_brake_pendulum':bar(-8,8,16,16,M.METAL);break;
    case 'thermite_weld_safe':cup(6);bar(-4,4,2,2,M.METAL);bar(-6,-5,3,3,M.ALKALI);break;
    case 'acid_etch_circuit':bar(-5,-3,2,4,M.IRON);bar(4,6,2,4,M.COPPER);break;
    case 'vacuum_pressure_bet':bar(-11,-11,2,15,M.GLASS);break;
    default:bar(-6,6,2,3,M.METAL);
  }
}

export function mechanism(c:CanvasRenderingContext2D,q:EventSite,t:number) {
  const arm=(a:number,length:number)=>{
    c.beginPath();c.moveTo(0,0);c.lineTo(Math.sin(a)*length,Math.cos(a)*length);c.stroke();
  };
  c.save();c.translate(0,-10);
  switch(q.id){
    case 'eddy_brake_pendulum':
      c.translate(0,-6);
      c.rotate(Math.sin(t/7)*1.1*Math.max(0,1-q.progress/60));arm(0,10);
      c.fillRect(-3,8,6,6);break;
    case 'steam_turbine_cache':
      for(let i=0;i<6;i++) arm(q.progress*.24+i*Math.PI/3,6);
      break;
    case 'prism_beam_lock':
      for(const side of [-1,1]) {
        c.save();c.translate(side*5,2);
        arm(side*(q.progress&(side<0?1:2)?-2.4:-1.15),8);c.restore();
      }
      c.strokeRect(-1,-5,3,3);break;
    case 'smoke_sensor_trap':c.fillStyle='#ff764e';c.fillRect(-8,2,16,1);break;
    case 'resonance_bell_shrine':
      c.beginPath();c.arc(0,3,6,Math.PI,Math.PI*2);c.stroke();
      c.fillRect(-1,4,3,2);
      if(q.progress){c.beginPath();c.arc(0,2,5+(t-(q.last??0))%60/8,0,7);c.stroke();}
      break;
    case 'acid_etch_circuit':
      c.fillStyle='#ff6454';c.fillRect(-6,2,4,2);c.fillStyle='#7dccff';c.fillRect(3,2,4,2);break;
    case 'vacuum_pressure_bet':
      c.strokeRect(-11,-6,22,15);c.fillRect(-10,-5,20*q.progress/480,2);break;
    default:
      c.strokeRect(-4,-1,8,5);c.fillRect(-1,0,2,2);
      if(q.progress) c.fillRect(-6,-4,Math.min(12,q.progress),1);
  }
  c.restore();
}
