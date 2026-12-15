import type { Enemy } from '../EnemyBody';
import { diamond } from '../SpriteSignals';
import type { InteractiveEnemyKind } from './BiomeInteractiveEnemies';

type Palette = readonly [string,string,string,string];
type Canvas = CanvasRenderingContext2D;
export const pigments: Record<InteractiveEnemyKind, Palette> = {
  rock_shell_carrier: ['#342f34','#776458','#baa186','#fae58f'],
  marsh_gas_cyst: ['#11291e','#376f47bc','#83b44f','#ddffa1'],
  arcing_hydra: ['#16204a','#57b1c9b4','#6decff','#faf6bf'],
  ballast_lurker: ['#0f232e','#38767e','#90ddbd','#f4eeb2'],
  alkaline_spore_sac: ['#322c38','#939484','#d2ded3','#fffcdb'],
  acid_drip_leech: ['#1e301a','#497036','#a0d01a','#f2ff7b'],
  mag_lev_hammerguard: ['#110f20','#454562','#7197f2','#acf4ff'],
  crucible_solderer: ['#391729','#a05b32','#ed842c','#fff3a4'],
  cryo_oil_leech: ['#1e132d','#583c2e','#926745dc','#9de4f4'],
  supercooled_brittle_spider: ['#2a2e56','#718ccd','#adf7ff','#edfdff'],
  refracting_prism_wraith: ['#362261','#9459db','#b8f8ff','#fff1be'],
  resonant_tuning_warden: ['#362741','#8f664f','#e2b263','#ffedc2'],
};
function wave(c: Canvas, x: number, y: number, w: number, h: number, tilt: number, color: string) {
  c.fillStyle = color;
  for (let j = 0; j < 30; j++) {
    const a = j*Math.PI/15, u = w*Math.cos(a);
    c.fillRect(x+Math.round(u),y+Math.round(h*Math.sin(a)+u*tilt),1,1);
  }
}
export function drawInteractive(c: Canvas, e: Enemy, p: Palette, t: number, b: number) {
  const [ink, dark, light, glow] = p, angle = t*.12;
  switch (e.kind) {
    case 'rock_shell_carrier':
      c.fillStyle=ink;
      for (let i = 0;i < 3;i++) c.fillRect(-5+i*4,1,2,3+(i+b)%2);
      c.fillRect(-5,-2,11,5); c.fillRect(-4,-4,7,2);
      c.fillStyle=dark; c.fillRect(-4,-2,7,4); c.fillRect(-3,-4,5,2);
      c.fillStyle=light; c.fillRect(-3,-4,4,1); c.fillRect(-4,-3,1,3);
      c.fillStyle=glow; c.fillRect(4,0,2,1);
      if (e.response?.fracture) { c.fillRect(0,-4,1,2); c.fillRect(-1,-2,1,3); }
      if (e.flash) for (let i = 0;i<4;i++) c.fillRect(i*4-7,(t+i*5)%9-5,2,1);
      break;
    case 'marsh_gas_cyst':
      diamond(c,0,b,5,6,dark,dark);
      wave(c,0,b,4+b,4,0,light);
      c.fillStyle=glow;
      for (let i=0;i<3;i++) c.fillRect(i*3-3,1-((t>>2)+i*3)%10,1,1);
      c.fillStyle=ink; c.fillRect(-2,2,5,2);
      break;
    case 'arcing_hydra':
      c.fillStyle=dark;
      for (let i=0;i<4;i++) c.fillRect(-2-i,-4+i+b,5+2*i,1);
      c.fillStyle=glow; c.fillRect(-3,-3+b,5,1);
      for (let u=-4;u<=4;u+=2) for (let v=0;v<5;v++) {
        c.fillStyle=(t+v+u)%4?light:glow;
        c.fillRect(u+Math.round(Math.sin(angle*3+u+v)),v,1,1);
      }
      break;
    case 'ballast_lurker':
      diamond(c,0,0,6,4,ink,dark);
      for (const u of [-3,2]) diamond(c,u,0,2,3,light,e.response?.deep?glow:dark);
      c.fillStyle=ink; c.fillRect(-6,-1-b,2,3+2*b);
      break;
    case 'alkaline_spore_sac':
      c.fillStyle=dark; c.fillRect(-2,0,5,4);
      c.fillStyle=light; c.fillRect(-5,-2+b,10,3); c.fillRect(-3,-4+b,6,2);
      c.fillStyle=glow; c.fillRect(-2,-3+b,2,1); c.fillRect(3,2+b,1,2);
      c.fillStyle=ink; c.fillRect(1,0+b,2,2);
      break;
    case 'acid_drip_leech':
      for (let j=0;j<4;j++) {
        const u=Math.round(2*Math.sin(angle+j*.8));
        c.fillStyle=j%2?dark:light; c.fillRect(u-2,j*2-5,5-j%2,2);
        c.fillStyle=ink; c.fillRect(u-2,j*2-5,1,2);
      }
      diamond(c,1,3+b,1,2,light,glow);
      break;
    case 'mag_lev_hammerguard':
      diamond(c,0,0,5,6,ink,dark);
      if (!e.response?.crash) {
        wave(c,0,-1,7,2,Math.sin(angle)*.6,light);
        wave(c,0,1,6,2,-Math.sin(angle)*.6,glow);
      }
      c.fillStyle=glow; c.fillRect(-1,-1,2,2);
      break;
    case 'crucible_solderer':
      c.fillStyle=ink; c.fillRect(-3,-3,7,6); c.fillRect(-5,-5,5,8);
      c.fillStyle=dark; c.fillRect(0,-1,5,3); c.fillRect(3,1,4,1);
      c.fillStyle=light; c.fillRect(-4,-4,3,5);
      c.fillStyle=glow; c.fillRect(-4,-2,3,1+b); c.fillRect(3,-2,1,1);
      c.fillStyle=ink; c.fillRect(-3,2,2,2+b); c.fillRect(2,2,2,3-b);
      break;
    case 'cryo_oil_leech':
      c.fillStyle=dark; c.fillRect(-5,-1,11,4);
      for (let i=-3;i<=3;i+=3) diamond(c,i,-1,2,3,light,e.response?.armor?glow:ink);
      c.fillStyle=ink; c.fillRect(-4,2+b,1,2);
      break;
    case 'supercooled_brittle_spider':
      for (let j=0;j<6;j++) {
        const d=j<3?-1:1, a=j%3;
        c.fillStyle=light; c.fillRect(d*(3+a),-3+a,1,4);
        c.fillStyle=glow; c.fillRect(d*(4+a),a,1,2+(j+b)%2);
        c.fillStyle=dark; c.fillRect(d*(5+a),5-(t+j)%4,1,1);
      }
      diamond(c,0,0,3,4,dark,light); diamond(c,0,0,1,2,glow,glow);
      break;
    case 'refracting_prism_wraith': {
      const seam=Math.round(3*Math.cos(angle));
      for (let i=0;i<9;i++) {
        const span=i>>1, u=Math.round(seam*(8-i)/8);
        c.fillStyle=light; c.fillRect(u-span,i-4,span+1,1);
        if (span) { c.fillStyle=dark; c.fillRect(u+1,i-4,span,1); }
        c.fillStyle=e.response?.clouded?ink:glow; c.fillRect(u,i-4,1,1);
      }
      break;
    }
    case 'resonant_tuning_warden':
      c.fillStyle=dark; c.fillRect(-1,-1,3,7);
      c.fillStyle=light; c.fillRect(-4,0,9,2);
      for (const x of [-4,3]) {
        const fork = x+Math.sign(x)*b;
        c.fillRect(fork,-5,2,6); c.fillStyle=glow; c.fillRect(fork,-5,2,2); c.fillStyle=light;
      }
      if (e.timer > 76) {
        wave(c,0,0,96-e.timer,96-e.timer,0,glow);
        wave(c,0,0,102-e.timer,102-e.timer,0,light);
      }
  }
}
