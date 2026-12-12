import { MATERIAL_COUNT } from '../core/materials';
export type ProbeKind = 'point'|'line'|'region';
export const CAP = 600;
const common = ['tick','seconds','timestampMs'];
export const pointFields = [...common,'material','phase','density','temperature','dTdt','qx','qy','margin',
  'vx','vy','speed','direction','staticPressure','dynamicPressure','vorticity','oxygen','fuelGas','fuelVoxelPct',
  'inertVoxelPct','toxicVoxelPct','steamVoxelPct','status','conductive','energized','jouleHeat','irradiance',
  'red','green','blue','lightSourceTick','lightAvailableTick','lightSourceFrame','lightBackend',
  'legacyLux','legacyAvailableTick','legacyFrame','pulsePressure','airTemperature','liquidPressure',
  'voltage','currentDensity','magneticX','magneticY','magneticZ','magneticMagnitude',
  'eddyHeat','electricHeat','charge','alkalinity'];
export const lineFields = [...common,'meanNormalVelocity','peakSpeed','meanStaticPressure','liquidPxPerSec',
  'powderPxPerSec','gasPxPerSec','liquidMassPerSec','powderMassPerSec','gasMassPerSec','eulerVolumePerSec',
  'heatFlowPerSec','advectedHeatPerSec','conductiveHeatPerSec','totalCurrent'];
export const regionFields = [...common,'meanTemperature','minTemperature','maxTemperature','meanStaticPressure',
  'rigidCount','kineticEnergy','sensibleHeat','heatCapacity',
  'magneticFlux','fluxRate',...Array.from({length:5},(_,j)=>['material'+(j+1),'count'+(j+1),
    'rate'+(j+1),'conversionRate'+(j+1)]).flat()];
export interface ProbeContextRow {preset:string;seed:string;factors:string}
export class ProbeRing {
  readonly capacity=CAP;
  readonly fields:readonly string[];
  private readonly index:Record<string,number>=Object.create(null);
  private readonly data:Float32Array;
  readonly contexts=new Array<ProbeContextRow|undefined>(CAP);
  readonly previous=new Uint32Array(MATERIAL_COUNT);
  readonly conversions=new Int32Array(MATERIAL_COUNT);
  readonly histogram=new Uint32Array(MATERIAL_COUNT);
  readonly accum=new Float64Array(7);
  x=0;y=0;x1=0;y1=0;active=false;generation=0;count=0;
  previousFlux=NaN;
  head=0;status=0;joules=0;previousTick=-1;
  constructor(readonly kind:ProbeKind,readonly id:number){
    this.fields=kind==='point'?pointFields:kind==='line'?lineFields:regionFields;
    this.data=new Float32Array(CAP*this.fields.length);
    this.fields.forEach((key,j)=>{this.index[key]=j;});
  }
  reset(generation:number){
    this.head=this.count=this.status=this.joules=0;this.generation=generation;this.previousTick=-1;
    this.previousFlux=NaN;
    this.accum.fill(0);this.previous.fill(0);this.conversions.fill(0);this.contexts.fill(undefined);
  }
  fieldIndex(key:string){return this.index[key]??-1;}
  row(row:number){return (this.head-this.count+row+CAP)%CAP;}
  value(row:number,field:number){
    if(row<0||row>=this.count||field<0||field>=this.fields.length)return NaN;
    return this.data[this.row(row)*this.fields.length+field];
  }
  latest(key:string){return this.value(this.count-1,this.fieldIndex(key));}
  store(slot:number,key:string,v:number){this.data[slot*this.fields.length+this.index[key]]=v;}
  put(key:string,v:number){this.store((this.head+CAP-1)%CAP,key,v);}
  begin(tick:number,now:number,context?:ProbeContextRow){
    const slot=this.head,stride=this.fields.length;
    this.data.fill(NaN,slot*stride,(slot+1)*stride);this.contexts[slot]=context;
    this.head=(slot+1)%CAP;this.count=Math.min(CAP,this.count+1);
    this.put('tick',tick);this.put('seconds',tick/60);this.put('timestampMs',now);
  }
}
