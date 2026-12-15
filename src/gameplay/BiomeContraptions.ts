import { AIR, CRYSTAL, GAS, METAL, PRISM_CRYSTAL, WOOD, phase } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { LightField } from '../render/LightField';
import { conductiveArc } from './ConductiveArc';
import { tracePrism, type PrismRay } from './ElementSpells';
import { observePrismLight } from './PrismSignals';

import { drawPressureFixtures, nearbyPressure, usePressureDevice, type PressureDevice } from './MainlinePressure';
import { lightNaturalFluidSites,tickNaturalFluidSites } from './NaturalFluids';

type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
type Vent = Rect & {kind:'vent'; chamber:Rect; dirX:-1|1};
type Door = Rect & {kind:'photoDoor'; sensorX:number; sensorY:number};
type Emitter = Point & {kind:'emitter'; angle:number};
export type BiomeDevice = (Point & {kind:'arc'|'drain'}) | Emitter | Vent | Door | PressureDevice;

const none = () => undefined;
const cell = (s: SimulationEngine, x: number, y: number) => s.world.mat[Math.floor(y)*s.world.width+Math.floor(x)];
function solidRect(s: SimulationEngine, r: Point, width: number, height: number, m: number) {
  for (let j=0;j<height;j++) for (let i=0;i<width;i++) s.world.set(r.x+i,r.y+j,m);
}
export function stampBiomeDevices(s: SimulationEngine, devices: readonly BiomeDevice[]) {
  for (const d of devices) {
    if (d.kind==='drain') solidRect(s,d,48,4,WOOD);
    if (d.kind==='arc') solidRect(s,d,1,1,METAL);
    if (d.kind==='vent') {
      solidRect(s,d,d.width,d.height,CRYSTAL);
    }
    if (d.kind==='photoDoor') solidRect(s,d,d.width,d.height,METAL);
    if (d.kind==='emitter') {
      const dx=Math.round(Math.cos(d.angle)),dy=Math.round(Math.sin(d.angle));
      s.world.set(d.x-2*dx,d.y-2*dy,PRISM_CRYSTAL);
    }
  }
}
function illuminated(s:SimulationEngine, rays:readonly PrismRay[], x:number, y:number) {
  for (const r of rays) {
    if (!r.depth) continue;
    const dx=r.endX-r.x, dy=r.endY-r.y, length=dx*dx+dy*dy;
    if (!length) continue;
    const f=((x-r.x)*dx+(y-r.y)*dy)/length;
    if (f<0 || f>1) continue;
    const a=r.x+f*dx, b=r.y+f*dy;
    if (Math.abs(a-x)>2.2 || Math.abs(b-y)>2.2) continue;
    // A wall even one pixel thick must not light a sensor on its far side.
    let visible=true;
    for (let i=0;i<=4;i++) {
      const m=cell(s,a+(x-a)*i/4,b+(y-b)*i/4);
      if (m!==AIR && phase[m]!==GAS && m!==PRISM_CRYSTAL && m!==CRYSTAL) {visible=false;break;}
    }
    if (visible) return true;
  }
  return false;
}
type DoorState = { d:Door; charge:number; travel:number; wandUntil:number };
type VentState = { d:Vent; opened:boolean };
type EmitterState = { d:Emitter; rays:PrismRay[] };
export class BiomeContraptions {
  readonly doors: DoorState[]=[];
  readonly vents: VentState[]=[];
  readonly lamps: EmitterState[]=[];
  readonly arcs: Point[]=[];
  readonly drains: Point[]=[];
  readonly pressure: {d: PressureDevice; on: boolean}[] = [];
  dispose: () => void = none;
  clock=0; dischargeCount=0;
  onWarn?: (x:number,y:number)=>void;
  constructor(private s:SimulationEngine,devices:readonly BiomeDevice[]) {
    for (const d of devices) {
      if (d.kind==='photoDoor') this.doors.push({d,charge:0,travel:0,wandUntil:-1});
      else if (d.kind==='vent') {
        const c=d.chamber;
        s.atmosphere.seedChamber(c.x,c.y,c.width,c.height,0.30);
        this.vents.push({d,opened:false});
      }
      else if (d.kind==='emitter') this.lamps.push({d,rays:[]});
      else if (d.kind==='arc') this.arcs.push(d);
      else if (d.kind==='drain') this.drains.push(d);
      else if (d.kind==='blower' || d.kind==='sluice') this.pressure.push({d, on:false});
    }
    this.bindOptics();
  }
  nearPressure(x: number, y: number) { return nearbyPressure(this.s, this.pressure ?? [], x, y); }
  usePressure(x: number, y: number) {
    const valve = this.nearPressure(x, y);
    return valve ? usePressureDevice(this.s, valve) : false;
  }
  bindOptics() {
    this.dispose?.();
    const s = this.s;
    this.dispose=this.doors.length?observePrismLight(s.world,rays=>{
      for(const a of this.doors)
        if (illuminated(s,rays,a.d.sensorX,a.d.sensorY)) a.wandUntil=this.clock+3;
    }):none;
  }
  private stepVent(v:VentState) {
    if(v.opened) return;
    const d=v.d;
    let streak=0;
    for(let y=d.y;y<d.y+d.height;y++) {
      let open=true;
      for(let x=d.x-1;x<=d.x+d.width;x++) {
        const m=cell(this.s,x,y);
        if(m!==AIR && phase[m]!==GAS) {open=false;break;}
      }
      streak=open?streak+1:0;
      if(streak>=4) {
        v.opened=true;
        this.s.atmosphere.openVent(d.x+(d.width>>1),y-1,d.dirX,0);
        return;
      }
    }
  }
  private stepDoor(a:DoorState) {
    const d=a.d;
    if(a.charge<48) {
      let lit=this.clock<=a.wandUntil;
      if(!lit) for(const lamp of this.lamps) {
        if(illuminated(this.s,lamp.rays,d.sensorX,d.sensorY)) {lit=true;break;}
      }
      if(lit) a.charge++;
      if(a.charge<48) return;
    }
    // Split shutter: each leaf retracts from the middle toward its own jamb.
    if(a.travel>=Math.ceil(d.width/2)) return;
    const x0=d.x+Math.floor((d.width-1)/2)-a.travel, x1=d.x+Math.floor(d.width/2)+a.travel;
    a.travel++;
    for(let j=0;j<d.height;j++) {
      const y=d.y+j;
      if(x0>=d.x && cell(this.s,x0,y)===METAL) this.s.brush(x0,y,0,AIR);
      if(x1<d.x+d.width && x1!==x0 && cell(this.s,x1,y)===METAL) this.s.brush(x1,y,0,AIR);
    }
  }
  private emitNatural=(x:number,y:number,m:number)=>this.s.brush(x,y,0,m);
  step() {
    this.clock++;
    tickNaturalFluidSites(this.s.world,this.clock,this.emitNatural);
    for(const a of this.arcs) {
      if(cell(this.s,a.x,a.y)!==METAL) continue;
      if(this.clock%180===138) this.onWarn?.(a.x,a.y);
      if(this.clock%180!==0) continue;
      conductiveArc(this.s,a.x,a.y,380,[],undefined,none,none);
      this.dischargeCount++;
    }
    for(const v of this.vents) this.stepVent(v);
    for(const lamp of this.lamps) {
      const d=lamp.d;
      if(cell(this.s,d.x-2*Math.round(Math.cos(d.angle)),d.y-2*Math.round(Math.sin(d.angle)))!==PRISM_CRYSTAL) {
        lamp.rays.length=0;continue;
      }
      lamp.rays=tracePrism(this.s,d.x,d.y,d.angle,none,none,none,undefined,false,true);
    }
    for(const door of this.doors) this.stepDoor(door);
  }
  light(f:LightField) {
    lightNaturalFluidSites(this.s.world,this.clock,f);
    for(const a of this.arcs) if(this.clock%180>=138 && cell(this.s,a.x,a.y)===METAL)
      f.point(a.x,a.y,106,136,244,12+(this.clock%9)*2);
    for(const a of this.lamps) if(a.rays.length) f.point(a.d.x,a.d.y,158,108,236,26);
    for(const a of this.doors) f.emit(a.d.sensorX,a.d.sensorY,100,75+a.charge*3,180);
  }
  draw(c:CanvasRenderingContext2D) {
    c.save();c.lineWidth=1;
    drawPressureFixtures(c,this.pressure ?? []);
    for(const a of this.lamps) for(const r of a.rays) {
      c.strokeStyle=r.depth?'rgba(128,225,241,.70)':'rgba(202,172,250,.78)';
      c.beginPath();c.moveTo(r.x,r.y);c.lineTo(r.endX,r.endY);c.stroke();
    }
    for(const a of this.doors) {
      c.fillStyle=a.charge===48?'#9affbd':'#b695d7';
      c.fillRect(a.d.sensorX-1,a.d.sensorY-2,3,5);
    }
    c.restore();
  }
}
