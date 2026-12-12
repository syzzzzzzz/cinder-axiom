import { electromagneticFor } from '../physics/ElectromagneticCoupling';
import { faradaicFor } from '../physics/FaradaicChemistry';
import { fieldPoint, sectionCurrent } from './ProbeFields';
import { hydrostaticFor } from '../physics/HydrostaticPressure';
import type { SimulationEngine } from '../core/SimulationEngine';
import { conductiveFace } from '../core/ThermalEngine';
import type { RigidBodySystem } from '../physics/RigidBody2D';
import * as M from '../core/materials';
import { ProbeRing } from './ProbeRing';
const phases={SOLID:0,POWDER:1,LIQUID:2,GAS:3,FIRE:4};
const gasGroup=Uint8Array.from(M.properties,p=>p.phase!=='GAS'?0:p.id===M.STEAM?4:
  p.id===M.ACID_GAS||p.id===M.WHITE_FUME||p.id===M.SMOKE?3:p.oxygenDemand>0?1:
  p.id===M.COLD_NITROGEN||p.id===M.CARBON_DIOXIDE?2:5);
const topMat=Array.from({length:5},(_,j)=>'material'+(j+1));
const topCount=Array.from({length:5},(_,j)=>'count'+(j+1));
const topConverted=Array.from({length:5},(_,j)=>'conversionRate'+(j+1));
const topRate=Array.from({length:5},(_,j)=>'rate'+(j+1));
function near(a:number,b:number){return Math.abs(a)<Math.abs(b)?a:b;}
const massAir=M.density[M.AIR];
function airRho(t:number){return massAir*293.15/Math.max(65,273.15+t);}
function face(s:SimulationEngine,i:number,j:number){return s.thermal.diffusionActive?conductiveFace(s.world,i,j):0;}
function axisFlux(s:SimulationEngine,i:number,x:number,n:number,stride:number){
  return ((x>0?face(s,i-stride,i):0)+(x+1<n?face(s,i,i+stride):0))*.5;
}
export function samplePoint(s:SimulationEngine,r:ProbeRing,oldT:number){
  const w=s.world,x=r.x,y=r.y,i=y*w.width+x,m=w.mat[i],p=M.properties[m],t=w.temp[i]+w.tempFraction[i];
  r.put('material',m);r.put('density',p.density);r.put('phase',phases[p.phase]);r.put('temperature',t);
  r.put('dTdt',r.previousTick<0?NaN:(t-oldT)*60/(s.ticks-r.previousTick));
  r.put('qx',axisFlux(s,i,x,w.width,1));r.put('qy',axisFlux(s,i,y,w.height,w.width));
  let margin=p.ignitionTemp-t;
  if(p.meltTo!==null)margin=near(margin,p.meltTemp-t);
  if(p.freezeTo!==null)margin=near(margin,p.freezeTemp-t);
  if(p.boilTo!==null)margin=near(margin,p.boilTemp-t);
  if(p.condenseTo!==null)margin=near(margin,p.condenseTemp-t);
  if(p.sublimateTo!==null)margin=near(margin,p.sublimateTemp-t);
  r.put('margin',Number.isFinite(margin)?margin:NaN);
  const em=electromagneticFor(w), chem=faradaicFor(w);
  if(em)fieldPoint(em,r);
  if(chem){
    r.put('charge',chem.chargeAt(x,y));
    r.put('alkalinity',chem.alkalinityAt(x,y));
  }
  const hydraulic=hydrostaticFor(w);
  if(hydraulic&&M.phase[m]===M.LIQUID)r.put('liquidPressure',hydraulic.pressureAt(x,y));
  const g=s.airflow;
  if(g.openAt(x,y)){
    const vx=g.velocityX(x,y),vy=g.velocityY(x,y),v2=vx*vx+vy*vy,airT=g.airTemperatureAt(x,y);
    r.put('vx',vx);r.put('vy',vy);r.put('speed',Math.sqrt(v2));r.put('airTemperature',airT);
    r.put('direction',v2?Math.atan2(vy,vx)*180/Math.PI:NaN);
    r.put('staticPressure',g.staticPressureAt(x,y));r.put('pulsePressure',g.pressureAt(x,y)-g.staticPressureAt(x,y));
    r.put('dynamicPressure',.5*airRho(airT)*v2);r.put('vorticity',g.vorticityAt(x,y));
  }
  let fuel=0,inert=0,toxic=0,steam=0,n=0;
  for(let b=Math.max(0,y-2);b<=Math.min(w.height-1,y+2);b++)for(let a=Math.max(0,x-2);a<=Math.min(w.width-1,x+2);a++){
    const k=gasGroup[w.mat[b*w.width+a]];if(!k)continue;
    n++;if(k===1)fuel++;else if(k===2)inert++;else if(k===3)toxic++;else if(k===4)steam++;
  }
  r.put('fuelVoxelPct',100*fuel/n);r.put('inertVoxelPct',100*inert/n);
  r.put('toxicVoxelPct',100*toxic/n);r.put('steamVoxelPct',100*steam/n);
  if(s.atmosphere.enabled){
    r.put('oxygen',20.95*s.atmosphere.oxygenAt(x,y));r.put('fuelGas',100*s.atmosphere.fuelAt(x,y));
  }
  const flags=w.flags[i],pending=w.phaseHeat[i]>0;
  const status=r.status|(p.boilTo!==null&&pending&&t>=p.boilTemp-.01?1:0)
    |(p.sublimateTo!==null&&pending?8:0)|(flags&M.BURNING||p.phase==='FIRE'?16:0)|(!s.chunks.isAwake(x,y)?32:0);
  r.put('status',status);r.put('conductive',Number(p.sigma>0));
  r.put('energized',Number(!!(flags&M.ELECTRIC)||r.latest('currentDensity')>0));r.put('jouleHeat',r.joules);
  r.joules=r.status=0;
}
const px=['liquidPxPerSec','powderPxPerSec','gasPxPerSec'];
const ms=['liquidMassPerSec','powderMassPerSec','gasMassPerSec'];
export function crossing(r:ProbeRing,x:number,y:number,bx:number,by:number,m:number,t:number){
  const phase=M.mobilePhase[m],k=phase===M.LIQUID?0:phase===M.POWDER?1:phase===M.GAS?2:-1;
  if(k<0||m===M.AIR||M.properties[m].phase==='FIRE')return;
  const dx=r.x1-r.x,dy=r.y1-r.y,ax=r.x+.5,ay=r.y+.5;
  const sa=(x-ax)*dy-(y-ay)*dx,sb=(bx-ax)*dy-(by-ay)*dx;
  // A pixel centre exactly on the section belongs to the same physical side after endpoint reversal.
  const boundaryPositive=dy<0||(dy===0&&dx<0);
  if((sa===0?boundaryPositive:sa>0)===(sb===0?boundaryPositive:sb>0))return;
  const f=-sa/(sb-sa),u=((x+(bx-x)*f-ax)*dx+(y+(by-y)*f-ay)*dy)/(dx*dx+dy*dy);
  if(u<0||u>=1)return; // half-open endpoint convention for contiguous sections
  const sign=sb>sa?1:-1;
  r.accum[k]+=sign;r.accum[k+3]+=sign*M.density[m];
  r.accum[6]+=sign*M.heatCapacity[m]*(t-20); // sensible anomaly relative to 20°C, not absolute SI enthalpy
}
export function sampleLine(s:SimulationEngine,r:ProbeRing){
  const w=s.world,g=s.airflow,dx=r.x1-r.x,dy=r.y1-r.y,len=Math.hypot(dx,dy),nx=dy/len,ny=-dx/len;
  const em=electromagneticFor(w);
  if(em)r.put('totalCurrent',sectionCurrent(em,r));
  const steps=Math.max(1,Math.ceil(len)),ds=len/steps;
  let flow=0,area=0,peak=0,pressure=0,conduction=0,airHeat=0;
  for(let j=0;j<steps;j++){
    const f=(j+.5)/steps,x=Math.floor(r.x+.5+dx*f),y=Math.floor(r.y+.5+dy*f),i=y*w.width+x;
    conduction+=(nx*axisFlux(s,i,x,w.width,1)+ny*axisFlux(s,i,y,w.height,w.width))*ds;
    if(!g.openAt(x,y))continue;
    const vx=g.velocityX(x,y),vy=g.velocityY(x,y),vn=vx*nx+vy*ny;
    area+=ds;flow+=vn*ds;peak=Math.max(peak,Math.hypot(vx,vy));pressure+=g.staticPressureAt(x,y)*ds;
    if(w.mat[i]===M.AIR)airHeat+=vn*ds*M.heatCapacity[M.AIR]*(g.airTemperatureAt(x,y)-20);
  }
  const hz=60/Math.max(1,s.ticks-r.previousTick);
  r.put('meanNormalVelocity',flow/area);r.put('meanStaticPressure',pressure/area);
  r.put('peakSpeed',area?peak:NaN);r.put('eulerVolumePerSec',flow*60);
  for(let j=0;j<3;j++){r.put(px[j],r.accum[j]*hz);r.put(ms[j],r.accum[j+3]*hz);}
  const advected=r.accum[6]*hz+airHeat*60;
  r.put('heatFlowPerSec',conduction*60+advected);
  r.put('advectedHeatPerSec',advected);r.put('conductiveHeatPerSec',conduction*60);
  r.accum.fill(0);
}
export function sampleRegion(s:SimulationEngine,r:ProbeRing,bodies?:RigidBodySystem){
  const w=s.world,g=s.airflow,h=r.histogram,prior=r.previous;
  const x0=Math.min(r.x,r.x1),y0=Math.min(r.y,r.y1),x1=Math.max(r.x,r.x1),y1=Math.max(r.y,r.y1);
  let n=0,open=0,ts=0,tmin=Infinity,tmax=-Infinity,ps=0,capacity=0,sensible=0;
  const b=electromagneticFor(w)?.magnetic;
  let flux=0;
  h.fill(0);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const i=y*w.width+x,m=w.mat[i],t=w.temp[i]+w.tempFraction[i];h[m]++;n++;ts+=t;
    if(b)flux+=b.magneticZ(x,y);
    capacity+=M.heatCapacity[m];sensible+=M.heatCapacity[m]*(t-20);
    tmin=Math.min(tmin,t);tmax=Math.max(tmax,t);
    if(g.openAt(x,y)){ps+=g.staticPressureAt(x,y);open++;}
  }
  if(b){
    r.put('magneticFlux',flux);
    if(s.ticks>r.previousTick)r.put('fluxRate',(flux-r.previousFlux)*60/(s.ticks-r.previousTick));
  }
  r.previousFlux=b?flux:NaN;
  r.put('meanTemperature',ts/n);r.put('minTemperature',tmin);r.put('maxTemperature',tmax);
  // Grid inventory only: sensible anomaly matches the reference in crossing(), excludes latent heat.
  r.put('sensibleHeat',sensible);r.put('heatCapacity',capacity);
  r.put('meanStaticPressure',ps/open);
  let rigid=0,ke=0;
  if(bodies)for(let i=0;i<bodies.bodies.length;i++){
    const b=bodies.bodies[i];if(b.x<x0||b.x>=x1+1||b.y<y0||b.y>=y1+1)continue;
    rigid++;ke+=.5*(b.mass*(b.vx*b.vx+b.vy*b.vy)+b.inertia*b.omega*b.omega);
  }
  r.put('rigidCount',rigid);r.put('kineticEnergy',ke);
  // Lower ID breaks ties. Inventory rates include transport across the rectangle, not only chemistry.
  for(let rank=0;rank<5;rank++){
    let best=-1,max=0;
    for(let m=0;m<h.length;m++)if(h[m]>max){best=m;max=h[m];}
    if(best<0)break;
    r.put(topMat[rank],best);r.put(topCount[rank],max);
    r.put(topRate[rank],r.count<=1?NaN:60*(max-prior[best])/(s.ticks-r.previousTick));
    r.put(topConverted[rank],r.conversions[best]*60/Math.max(1,s.ticks-r.previousTick));
    prior[best]=max;h[best]=0;
  }
  r.conversions.fill(0);
  for(let m=0;m<h.length;m++)if(h[m]||prior[m]){
    let selected=false;for(let k=0;k<5;k++)if(r.latest(topMat[k])===m)selected=true;
    if(!selected)prior[m]=h[m];
  }
}
