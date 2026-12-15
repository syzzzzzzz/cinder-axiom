import { noteElectrolysis } from './meta/CombatWitness';
import { coefficients } from '../core/WorldModifiers';
import * as M from '../core/materials';
import { SimulationEngine } from '../core/SimulationEngine';
import { ElectricField } from '../physics/ElectricField';
import { MagneticField } from '../physics/MagneticField';
import { FaradaicChemistry } from '../physics/FaradaicChemistry';
import { lorentzX,lorentzY } from '../physics/ElectromagneticDynamics';
import { clear } from './PocketBottlePhysics';
import type { SpellTarget } from './WandCatalog';

export const FIELD_LABELS={
  MAGNET_PIN:'永磁锚钉',FLUX_PULSE:'交变磁通',ELECTRODE_PAIR:'双电极',RAIL_IMPULSE:'洛伦兹冲量',
  EMBER_SEED:'落火种',MERCURY_ORB:'水银珠',BRINE_ORB:'盐水珠',GALVANIC_DUST:'原电散粉',
};
export type FieldCard=keyof typeof FIELD_LABELS;
export type FieldResult=ReturnType<typeof castFieldSpell>;
const N=32,H=16;
const windows=new WeakMap<SimulationEngine,SimulationEngine>();

// Eddy cells require an intact 4×4 conductor. Phase-lock the local grid to the nearest
// intact solid tile, not to the last air pixel of a moving shot. Never bridge an insulator.
function alignPulse(w: SimulationEngine['world'], x: number, y: number) {
  let dx = 0, dy = 0, best = 13 ** 2;
  for (let j = -14; j <= 11; j++) {
    tile: for (let i = -14; i <= 11; i++) {
      const d2 = (i + 1.5) ** 2 + (j + 1.5) ** 2;
      if (d2 >= best || w.isBedrock(x + i, y + j) || w.isBedrock(x + i + 3, y + j + 3)) continue;
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
        const m = w.mat[(y + j + b) * w.width + x + i + a];
        if (M.phase[m] !== M.SOLID || !M.properties[m].sigma) continue tile;
      }
      best = d2;
      // Equivalent grid phase, smallest translation (at most two pixels per axis).
      dx = ((i + 2) & 3) - 2;
      dy = ((j + 2) & 3) - 2;
    }
  }
  return { dx, dy };
}

/** Temporary insulating patch; all quantities in solver units. Never enables scene-wide field ticking. */
export function castFieldSpell(s:SimulationEngine,card:FieldCard,px:number,py:number,angle:number,
  polarity:number,targets:readonly SpellTarget[]=[],retract=false,childSeq=0){
  const w=s.world,x=Math.floor(px),y=Math.floor(py);
  const result={card,x,y,polarity,placed:0,current:0,fluxRate:0,heat:0,hydrogen:0,dissolved:0,impulse:0};
  if(!Number.isFinite(px+py+angle)||w.isBedrock(x,y))return result;
  const pulse = card === 'FLUX_PULSE', rail = card === 'RAIL_IMPULSE';
  const offset = pulse ? alignPulse(w, x, y) : undefined;
  const ox = x - H + (offset?.dx ?? 0), oy = y - H + (offset?.dy ?? 0);
  const cx = x - ox, cy = y - oy;
  function heat(a:number,b:number,q:number,kind:'eddy'|'joule'){
    const solder=w.mat[b*w.width+a]===M.SOLDER;
    const dose=s.thermal.depositEnergy(a,b,q);
    result.heat+=dose;
    if(solder&&dose>0)for(const t of targets)t.onFieldHeat?.(a,b,dose,kind);
  }
  const vertical=Math.abs(Math.sin(angle))>Math.abs(Math.cos(angle));
  const contacts: [number, number][] = [];
  const put=(t:number,d:number,m:number)=>{
    const a=x+(vertical?t:d),b=y+(vertical?d:t);
    if (w.isBedrock(a, b) || !clear(w, px, py, a + .5, b + .5)) return false;
    const cell = w.mat[b * w.width + a];
    if (cell !== M.AIR && !(retract && card === 'ELECTRODE_PAIR' && M.conductiveLiquid(cell))) return false;
    // A rig's contacts are retractable. They close the solver circuit but must not fill the
    // room or embed the caster in solid metal. Original launchable program cards stay physical.
    if (retract) contacts.push([(b-oy)*N+(a-ox),m]);
    else { w.set(a,b,m);s.dirty.touch(a,b);s.changed=true; }
    result.placed++;
    return true;
  };
  const back=(vertical?Math.sin(angle):Math.cos(angle))>=0?-1:1;
  if (card === 'EMBER_SEED') {
    // Plant real fire in exposed air only. Combustion, liquids and damage stay in the simulation.
    // Fan out MULTI along the near face. The original line-of-sight check still gates each pixel.
    const offset = (childSeq % 2 ? -1 : 1) * Math.ceil(childSeq / 2) * 3;
    for (let d = 0; d < 3; d++) for (let t = -1; t <= 1; t++) put(t + offset, d * back, M.FIRE);
    return result;
  }
  if(card==='MERCURY_ORB'||card==='BRINE_ORB'){
    const m=card==='BRINE_ORB'?M.BRINE:M.MERCURY;
    // Saturated impacts spread along the near face, never replace previously paid parcels.
    for(let r=0;r<=9&&result.placed<22;r++){
      for(let d=0;d<=r&&result.placed<22;d++)for(let t=-r;t<=r&&result.placed<22;t++){
        if(Math.max(d,Math.abs(t))===r)put(t,d*back,m);
      }
    }
    return result;
  }
  if(card==='GALVANIC_DUST'){
    // A paired bimetal shaving touches its electrolyte along the impact face.
    for(let k=3;k>=0;k--){
      put(-1-k,0,polarity>0?M.IRON:M.COPPER);
      put(k,0,polarity>0?M.COPPER:M.IRON);
    }
  }
  if(card==='MAGNET_PIN')put(0,0,M.MAGNET);
  if(card==='ELECTRODE_PAIR'){
    put(-3*polarity,0,M.VOLTAGE_SRC);
    put(3*polarity,0,M.GROUND);
  }
  let local=windows.get(s);
  if(!local){local=new SimulationEngine(N,N);windows.set(s,local);}
  const patch=local.world;
  for(let i=0;i<N*N;i++){
    const a=ox+i%N,b=oy+(i>>5),j=b*w.width+a;
    const m=w.isBedrock(a,b)?M.AIR:w.mat[j];
    patch.mat[i]=m===M.FIRE||m===M.SPARK?M.AIR:m;
    patch.acidStrength[i]=m===M.ACID?w.acidStrength[j]:0;
  }
  for (const [i,m] of contacts) patch.mat[i]=m;
  const field=new MagneticField(patch),electric=new ElectricField(patch);
  const powered=card==='ELECTRODE_PAIR',passive=card==='GALVANIC_DUST';
  if(powered||passive){
    const chemistry=new FaradaicChemistry(patch);
    local.atmosphere.oxygen.fill(0);
    if(powered)electric.setVoltage(H-(vertical?3*polarity:0),H-(vertical?0:3*polarity),48);
    for(let tick=0;tick<8;tick++){
      chemistry.prepare(electric);
      electric.step();
      if(!electric.isPowered)break;
      electric.forEachHeatingCell((a,b,q)=>{
        if(!w.isBedrock(ox+a,oy+b)){
          heat(ox+a,oy+b,Math.min(12,q),'joule');
          const k=(oy+b)*w.width+ox+a;
          if(M.conductiveLiquid(w.mat[k])){
            w.flags[k]|=M.ELECTRIC;w.charge[k]=s.ticks;s.dirty.touch(ox+a,oy+b);
          }
        }
        result.current+=Math.hypot(electric.currentX(a,b),electric.currentY(a,b));
      });
      chemistry.step(local,electric);
    }
    result.hydrogen=chemistry.hydrogenParcels;
    result.dissolved=chemistry.dissolvedParcels;
    for(let i=0;i<N*N;i++){
      const a=ox+i%N,b=oy+(i>>5),j=b*w.width+a;
      if(w.isBedrock(a,b))continue;
      const m=patch.mat[i];
      if((m===M.HYDROGEN||m===M.BRINE)&&m!==w.mat[j]){
        const saline=powered&&m===M.HYDROGEN&&w.mat[j]===M.BRINE;
        w.reactAt(a,b,m,true);s.dirty.touch(a,b);s.changed=true;
        if (saline && w.mat[j]===M.HYDROGEN) noteElectrolysis(s,a,b);
      }
      if(m===M.ACID)w.acidStrength[j]=patch.acidStrength[i];
    }
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
      const a=ox+i*4,b=oy+j*4;
      if(w.isBedrock(a,b))continue;
      const g=s.atmosphere,k=(b>>2)*g.width+(a>>2);
      g.oxygen[k]=Math.min(1,g.oxygen[k]+local.atmosphere.oxygen[j*8+i]);
    }
  }
  if(pulse||rail){
    // A temporary axial source outside the collision raster. No permanent free terrain.
    field.step(0);
    field.step(1,undefined,[{x:cx,y:cy,mx:0,my:0,mz:polarity*8,vx:0,vy:0}]);
    result.fluxRate=field.flux({x0:cx-3,y0:cy-3,x1:cx+3,y1:cy+3}).rate;
    if (pulse) for (const t of targets) if (!t.dead) t.onFlux?.(x,y,result.fluxRate);
  }else{
    if(card==='MAGNET_PIN')field.setPolarization(H,H,0,0,polarity);
    field.step(0,electric);
  }
  for(let i=0;i<N*N;i++){
    const a=i%N,b=i>>5,xx=a+ox,yy=b+oy;
    // A shifted solve must never extend the original spell footprint.
    if (xx < x-H || xx >= x+H || yy < y-H || yy >= y+H) continue;
    const q=field.heatAt(a,b);
    if(q>0&&!w.isBedrock(xx,yy))heat(xx,yy,Math.min(120,q),'eddy');
  }
  const gain=coefficients(w).magnet;
  if(rail){
    // Integrate the sampled magnetic impulse on each exposed conductor, including off-centre torque.
    for(const body of s.explosions.rigid?.bodies??[]){
      if(Math.hypot(body.x-x,body.y-y)>body.radius+14)continue;
      let force=0,torque=0;
      for(let i=0;i<body.n;i++){
        const p=M.properties[body.mat[i]];
        if(!p.sigma)continue;
        const dx=body.cos*body.lx[i]-body.sin*body.ly[i],dy=body.sin*body.lx[i]+body.cos*body.ly[i];
        const a=body.x+dx,b=body.y+dy;
        if(Math.hypot(a-x,b-y)>14||!clear(w,px,py,a,b))continue;
        const z=field.magneticZ(Math.floor(a)-ox,Math.floor(b)-oy);
        const f=Math.max(-36,Math.min(36,z*p.sigma));
        force+=f;torque+=f*(dx*Math.sin(angle)-dy*Math.cos(angle));
      }
      if(!force)continue;
      const dv=Math.max(-6,Math.min(6,force/body.mass))*gain;
      body.vx+=lorentzX(Math.cos(angle),dv);body.vy+=lorentzY(-Math.sin(angle),dv);
      body.omega+=Math.max(-.35,Math.min(.35,torque/body.inertia))*gain;
      body.rest=0;result.impulse=dv;s.changed=true;
      return result;
    }
    // Accelerate an existing conductive packet only; no matter or direct damage on an empty cast.
    for(let r=0;r<=8;r++)for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
      const a=x+i,b=y+j,k=b*w.width+a;
      if(Math.max(Math.abs(i),Math.abs(j))!==r||w.isBedrock(a,b))continue;
      const m=w.mat[k];
      if(!M.properties[m].sigma||M.phase[m]===M.SOLID||!clear(w,px,py,a+.5,b+.5))continue;
      const bz=Math.max(-6,Math.min(6,field.magneticZ(H+i,H+j)))*gain;
      const vx=lorentzX(Math.cos(angle),bz),vy=lorentzY(-Math.sin(angle),bz);
      if(bz&&s.particles.lift(k,vx,vy)){result.impulse=bz;s.changed=true;}
      return result;
    }
  }
  for(const t of targets){
    if(t.dead||(!t.magneticArmor&&!t.magneticAnchorTicks))continue;
    const a=t.x+t.width/2-ox,b=t.y+t.height/2-oy;
    if(Math.hypot(a-cx,b-cy)>13)continue;
    if(pulse){
      const {rate}=field.flux({x0:a-2,y0:b-2,x1:a+2,y1:b+2});
      if(Math.abs(rate)>.28)t.hurt(Math.min(12,Math.abs(rate)),'环境涡流','FLUX_PULSE');
    }
    if(card==='MAGNET_PIN'&&result.placed){
      const strength=Math.min(1,Math.abs(field.magneticZ(a,b)))*polarity*gain;
      if(Math.abs(strength)>.01)t.onMagnet?.();
      if(t.vx!==undefined)t.vx+=(H-a)*strength*.25;
      if(t.vy!==undefined)t.vy+=(H-b)*strength*.25;
    }
  }
  return result;
}
