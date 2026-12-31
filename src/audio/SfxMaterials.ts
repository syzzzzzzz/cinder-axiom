// Deterministic procedural PCM: every layer is generated locally. Cache the dry one-shot, spatialize at emission.
export type SfxKind = 'coreChord'|'coilChord'|
  'breach'|'backdraft'|'brittle'|'chain'|'kill'|'cryo'|'thermite'|'ether'|'prism'|
  'strike'|'guard'|
  'valve'|'discovery'|'wand'|'footstep'|'hit'|'pixel'|'coin'|'heartbeat'|'hitstop'|'dash'|'wood'|'blast'|'chest'|
  'stress'|'collapse'|'splash'|'spark'|'pop'|'wind'|'acidBurst'|'inductionHit'|'hydrogenFlash'|
  'rigClick'|'oilWarning'|'floodWarning'|'attackWarning'|'stoneWarning'|'hissWarning'|'frostWarning';
export const duration: Record<SfxKind,number> = {
  coreChord:.76,coilChord:.62,
  breach:.72,backdraft:.62,brittle:.52,chain:.49,kill:.24,cryo:.31,thermite:.46,ether:.28,prism:.49,
  strike:.135,guard:.11,valve:.6,discovery:.38,wand:.13,footstep:.10,hit:.12,pixel:.075,coin:.2,
  heartbeat:.34,hitstop:.045,dash:.12,wood:.12,blast:.60,chest:.45,
  stress:.23,collapse:.58,splash:.37,spark:.092,pop:.081,wind:.9,acidBurst:.33,inductionHit:.29,hydrogenFlash:.38,
  rigClick:.10,oilWarning:.24,floodWarning:.31,attackWarning:.28,stoneWarning:.42,hissWarning:.37,frostWarning:.36,
};
// Bursty contacts are onset cues, not a retriggering sequencer. Rearm after silence, not every N frames.
interface Gate { gap: number; limit: number; hz: number; onset?: boolean }
const contacts: Partial<Record<SfxKind, Gate>> = {
  strike: { gap:.085, limit:2, hz:1950 },
  guard: { gap:.18, limit:1, hz:1450 },
  spark: { gap: .36, limit: 1, hz: 1450, onset: true },
  pixel: { gap: .18, limit: 4, hz: 1050, onset: true },
  pop: { gap: .52, limit: 1, hz: 820, onset: true },
  wood: { gap: .45, limit: 1, hz: 1150, onset: true },
  acidBurst: { gap: .55, limit: 1, hz: 1450, onset: true },
  stress: { gap: .65, limit: 1, hz: 1600, onset: true },
  collapse: { gap: .32, limit: 2, hz: 3400, onset: true },
  splash: { gap: .42, limit: 1, hz: 1500, onset: true },
  cryo: { gap: .44, limit: 1, hz: 2400, onset: true },
  thermite: { gap: .38, limit: 2, hz: 1700, onset: true },
  footstep: { gap: .18, limit: 4, hz: 730 },
  prism: { gap: .24, limit: 2, hz: 2600 },
  discovery: { gap: 10, limit: 1, hz: 1800 },
  rigClick: { gap: .3, limit: 1, hz: 1300 },
  wind: { gap: .24, limit: 1, hz: 970 },
  valve: { gap: .24, limit: 1, hz: 1600 },
};
export const contactGate = (id: SfxKind) => contacts[id];
export const soundGap = (id: SfxKind) => contacts[id]?.gap ?? (id.endsWith('Warning') ? .23 : id==='coin' ? .04 : .035);
export const isUiCue = (id: SfxKind) => id === 'discovery' || id === 'rigClick';
const heavy = ['breach','backdraft','brittle','chain','hitstop','heartbeat','collapse','hydrogenFlash'];
const distinct = ['kill','discovery','prism','chest','splash'];
export const priority = (s:SfxKind) => heavy.includes(s)||s.endsWith('Warning')?2:
  distinct.includes(s)?1:0;
export function materialId(id:string): SfxKind {
  const key=String(id).toUpperCase();
  if(key.includes('NITROGEN')||key.includes('CRYO')||key.includes('ICE')||key.includes('FROST'))return 'cryo';
  if(key.includes('THERMITE'))return 'thermite';
  if(key.includes('ETHER'))return 'ether';
  if(key.includes('PRISM')||key.includes('CRYSTAL'))return 'prism';
  if(key.includes('VALVE'))return 'valve';
  if(key.includes('COIN'))return 'coin';
  if(key.includes('STEP'))return 'footstep';
  if(key.includes('DISCOVER'))return 'discovery';
  if(key==='DASH')return 'dash';
  if(key.includes('WOOD'))return 'wood';
  if(key==='CHEST')return 'chest';
  if(key==='HIT')return 'hit';
  if(key==='SPARK')return 'spark';
  if(key==='PIXEL'||key==='IMPACT')return 'pixel';
  return 'wand';
}
export function signatureId(id:string): SfxKind {
  const s=String(id).toLowerCase();
  return s.includes('breach')?'breach':s.includes('backdraft')?'backdraft':s.includes('brittle')?'brittle':
    s.includes('chain')?'chain':'kill';
}
const tau=2*Math.PI;
export function sfxBuffer(c: BaseAudioContext,id:SfxKind,freq:number,chime=false,weight=1) {
  const len=Math.ceil(duration[id]*c.sampleRate), buf=c.createBuffer(1,len,c.sampleRate),out=buf.getChannelData(0);
  let rng=0x2c68439d,lp=0,last=0;
  const sin=(phase:number)=>Math.sin(tau*phase);
  const dec=(t:number,s:number)=>t<0?0:Math.exp(-t/s)*Math.min(1,t/.002);
  const icy=[[0,2319],[.016,4273],[.035,5103],[.061,3187]];
  const bell=(x:number,h:number)=>dec(x,.17)*(sin(x*h)+.30*sin(x*h*2)+.12*sin(x*h*3));
  const sweep=(x:number,a:number,b:number,span:number)=>{
    const k=Math.log(b/a)/span;
    return sin(a*Math.expm1(k*Math.min(span,Math.max(0,x)))/k + Math.max(0,x-span)*b);
  };
  for(let i=0;i<len;i++){
    const t=i/c.sampleRate;
    rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;
    const n=(rng>>>0)/2147483648-1,hi=n-last;last=n; lp+=.11*(n-lp);
    let v=0;
    switch(id) {
      case 'coreChord':
        v=.46*dec(t,.24)*sweep(t,96,49,.26)+.16*bell(t,139)+.10*bell(t,397);break;
      case 'coilChord':
        v=.42*dec(t,.19)*sin(57*t+.34*sin(119*t))+.19*bell(t,221)+.12*hi*dec(t,.06);break;
      case 'breach':
        v=.55*dec(t,.16)*sweep(t,120,38,.38)+.45*lp*dec(t,.21)+.16*bell(t-.02,freq*1.5);break;
      case 'backdraft': {
        const x=t-.09;
        v=t<.09?hi*.11*(t/.09)**2 : .62*dec(x,.16)*sweep(x,104,33,.36)+lp*dec(x,.23)*.82;
        break;
      }
      case 'chain':
        v=.25*dec(t,.09)*(sin(t*2172)+.7*sin(t*2911))+.19*hi*dec(t,.07)
          +.64*dec(t-.085,.095)*sweep(t-.085,114,37,.19);break;
      case 'brittle':
        for(const [time,h] of icy)v+=.15*dec(t-time,.046)*sin(t*h);
        v+=.19*hi*dec(t,.043)+.17*bell(t-.06,freq*2);break;
      case 'strike':v=.52*dec(t,.043)*sweep(t,178,68,.08)+.25*lp*dec(t,.041)+.12*bell(t,635);break;
      case 'guard':v=.24*dec(t,.054)*(sin(t*780)+.48*sin(t*1230))+.18*lp*dec(t,.027);break;
      case 'kill':v=.37*dec(t,.066)*sweep(t,147,55,.14)+.23*lp*dec(t,.047);break;
      case 'heartbeat':v=.5*(dec(t,.041)*sin(52*t)+.72*dec(t-.16,.048)*sin(52*(t-.16)));break;
      case 'hitstop':v=.66*dec(t,.024)*sweep(t,94,43,.045);break;
      case 'cryo':v=.17*hi*dec(t,.058)+.21*dec(t,.11)*(sin(t*2140)+.48*sin(t*3260));break;
      case 'thermite':v=.27*hi*dec(t,.27)+.14*lp*dec(t,.26)+.08*dec(t,.18)*sin(t*726+2*sin(t*36));break;
      case 'ether':v=.15*hi*dec(t,.10)+.40*dec(t-.018,.073)*sweep(t-.018,178,37,.13);break;
      case 'prism':v=.18*(bell(t,freq)+bell(t-.018,freq*2)+bell(t-.043,freq*1.5));break;
      case 'valve':v=.27*lp+.06*n;break;
      case 'discovery':v=.22*bell(t,freq)+.12*bell(t-.045,freq*1.5);break;
      case 'coin':v=.23*bell(t,freq)+.13*bell(t-.015,freq*1.5);break;
      case 'footstep':v=.33*lp*dec(t,.028)+.15*dec(t,.023)*sin(t*92);break;
      case 'hit':case 'wood':v=.30*n*dec(t,.028)+.35*dec(t,.05)*sweep(t,id==='wood'?240:156,55,.08);break;
      case 'wand':v=.27*dec(t,.055)*sweep(t,1180,280,.1)+.11*hi*dec(t,.04);break;
      case 'spark':v=.17*lp*dec(t,.056)+.065*dec(t,.042)*sweep(t,740,460,.055);break;
      case 'pop':v=.32*lp*dec(t,.022)+.15*dec(t,.023)*sweep(t,690,160,.038);break;
      case 'acidBurst':
        v=.32*hi*dec(t,.145)*(1+.25*sin(t*34))+.24*lp*dec(t-.058,.066)*sweep(t-.058,260,82,.15);break;
      case 'inductionHit':
        v=.24*dec(t,.092)*sweep(t,898,196,.18)+.18*bell(t,2269)+.31*hi*dec(t-.026,.039);break;
      case 'hydrogenFlash':
        v=.26*hi*dec(t,.033)+.49*lp*dec(t,.135)+.38*dec(t,.12)*sweep(t,166,38,.27);break;
      case 'wind':v=.35*lp;break;
      case 'rigClick':
        v=.35*hi*dec(t,.016)+.24*lp*dec(t-.044,.023)+.16*dec(t-.043,.018)*sin((t-.043)*1360);break;
      case 'oilWarning':v=.20*hi*(dec(t,.023)+dec(t-.095,.041))+.08*bell(t-.05,670);break;
      case 'floodWarning':v=.38*lp*dec(t,.12)+.22*dec(t,.12)*sweep(t,390,122,.28);break;
      case 'attackWarning':v=.24*bell(t,870)+.23*bell(t-.105,1305);break;
      case 'stoneWarning':v=.48*lp*dec(t,.16)+.22*dec(t,.12)*sweep(t,159,63,.19);break;
      case 'hissWarning':v=.21*hi*dec(t,.20)*(.65+.35*sin(t*11));break;
      case 'frostWarning':v=.19*bell(t,1390)+.19*bell(t-.13,2085);break;
      case 'pixel':v=.21*lp*dec(t,.032)+.07*dec(t,.033)*sin(t*315);break;
      case 'dash':v=.33*n*dec(t,.075)+.13*dec(t,.06)*sweep(t,2450,330,.12);break;
      case 'stress':
        v=.26*dec(t,.081)*sweep(t,169,91,.17)+.24*hi*dec(t-.031,.023)
          +.17*hi*dec(t-.112,.026);break;
      case 'collapse':
        v=(.21+.51*weight)*dec(t,.07+.12*weight)*sweep(t,118-26*weight,51-18*weight,.24)
          +(.31+.46*weight)*lp*dec(t,.15)+.30*hi*dec(t,.011)
          +hi*(.18*dec(t-.047,.063)+.21*weight*dec(t-.12,.085));break;
      case 'splash':
        v=.45*lp*dec(t,.068)+.33*hi*dec(t-.012,.045)
          +.23*dec(t,.075)*sweep(t,215,68,.13)+.09*hi*dec(t-.103,.09);break;
      case 'blast':v=.65*dec(t,.14)*sweep(t,124,32,.34)+.75*lp*dec(t,.22);break;
      case 'chest':v=.17*(bell(t,freq)+bell(t-.065,freq*2)+bell(t-.13,freq*1.5)+bell(t-.20,freq*3));break;
    }
    if(chime)v+=.22*bell(t-(id==='backdraft'?.09:0),freq);
    // Noise beds loop without fading to black every 600/900 ms. Their gain follows the live source.
    out[i] = Math.tanh(v) * (id === 'wind' || id === 'valve' ? 1 : Math.min(1, (len-i)/(c.sampleRate*.009)));
  }
  return buf;
}
