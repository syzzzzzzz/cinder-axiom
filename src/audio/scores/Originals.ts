import { midiToHz } from '../MusicTheory';
export const TRACK_IDS = ['mines','frozen_crystal','boss_crucible','sanctum'] as const;
export type TrackId = typeof TRACK_IDS[number];
type Parts = Record<string,(string|null)[][]>;
type Patterns = Record<string,Record<string,string>>;
type Score = {bpm:number;swing:number;drums:Patterns;parts:Parts};
const bar = (s:string) => s.split(' ').map(t=>t==='.' ? null : t);
const minesBass = [
  bar('D2! - - D2 . - D2 - . Eb2! D2 - . - C2 -'),
  bar('D2! - - D2 . - F2 - . G2 F2 - Eb2! - C2 -'),
  bar('D2! - - D2 . - D2 - . Eb2! D2 - . - A1 -'),
  bar('Bb1! - - Bb1 . - A1! - G1 - F1 - Eb2! - C2 D2'),
];
const minesLead = [
  bar('D4! - - . Eb4 - D4 - . A3 Bb3 - A3 - G3 -'),
  bar('F3! - - ~G3 A3 - - - . - G3 F3 Eb3! - D3 -'),
  bar('D4! - - . Eb4 - F4! - . D4 C4 - Bb3 - A3 -'),
  bar('Bb3! - - A3 G3 - F3 - Eb3! - F3 G3 A3! - - -'),
];
const crystalArp = [
  bar('F#4 A4 C#5 F#4 A4 C#5 F#4 A4 C#5 F#4 A4 C#5 F#4 E5 C#5 A4'),
  bar('D4 A4 C#5 D4 A4 C#5 D4 A4 C#5 D4 A4 C#5 E4 B4 G#4 E4'),
  bar('B3 F#4 A4 B3 F#4 A4 B3 F#4 A4 C#4 G#4 B4 C#4 G#4 B4 C#5'),
  bar('C#4 G#4 B4 D5 B4 G#4 C#4 G#4 B4 F4 G#4 B4 C#5 - - -'),
];
const bossTheme = [
  bar('E2! - - - - - F2! - E2! - - - . - G#2! -'),
  bar('A2! - - - G#2 - F2 - E2! - - - . - D2 -'),
  bar('E2! - - - - - F2! - G#2! - A2 - B2! - C3! -'),
  bar('B2! - A2 - G#2 - F2 - E2! - F2 D2 E2! - - -'),
];
const bossLead = [
  bar('E4! E3 F4 E3 G#4! E3 A4 E3 B4! E3 A4 E3 G#4 E3 F4 E3'),
  bar('E4! E3 F4 G#4 A4! - G#4 F4 E4! - D4 C4 B3! - - -'),
  bar('E4! E3 F4 E3 G#4! E3 B4! E3 C5! E3 B4 E3 A4 E3 G#4 E3'),
  bar('F4! - E4 D4 C4! - B3 A3 G#3! F3 G#3 B3 E4! - - -'),
];
const sanctumArp = [
  bar('D3 - A3 - E4 - F4 - A4 - - - E4 - - -'),
  bar('Bb2 - F3 - A3 - D4 - F4 - - - D4 - - -'),
  bar('G2 - D3 - A3 - Bb3 - D4 - - - A3 - - -'),
  bar('A2 - E3 - G3 - D4 - C#4 - - - A3 - - -'),
];
const mines:Score = {bpm:122,swing:0,parts:{bass:minesBass,lead:minesLead},drums:{
  L1:{Kick:'9... ..6. ..8. ....',Rim:'.... 5... .... 5..3',CHat:'6242 6242 6252 6243'},
  L2:{Kick:'9..7 ..8. .79. ..6.',Snare:'.... 9..2 .3.. 9..2',CHat:'7.52 7.52 7.52 7...',
    OHat:'.... .... .... ..7.',Anvil:'.... .... 6... ....'},
  L3:{Kick:'96.8 ..96 .89. .786',Snare:'.... 9.2. .3.2 9..3',Anvil:'8... ..6. 8... ..7.'},
  fill:{Kick:'9..7 ..8. .... ..89',Snare:'.... 9... 748. 9...',HiTom:'.... .... ...8 .7..',LoTom:'.... .... .... ..89'}
}};
const frozen_crystal:Score = {bpm:114,swing:0.08,parts:{arp:crystalArp},drums:{
  L2:{Kick:'9... ..7. ..8. ....',Snare:'.... 9..3 .2.. 9.2.',CHat:'7353 7353 7363 7353'}
}};
const boss_crucible:Score = {bpm:134,swing:0,parts:{theme:bossTheme,lead:bossLead},drums:{
  p1:{Kick:'9... ..8. .... .79.',Snare:'.... .... 9... ...2',Anvil:'8... 5... 9... ..6.',CHat:'6.4. 6.4. 6.4. 6.54'},
  p2:{Kick:'978. .797 8.97 .897',Snare:'.... 9..2 .... 9..2',OHat:'7.5. 7.5. 7.5. 7.65'},
  p3roll:{Snare:'2334 5566 7788 9999'},
  fill:{Snare:'.... 9... 748. 9...',HiTom:'.... .... ...8 .7..',LoTom:'.... .... .... ..89'}
}};
const sanctum:Score = {bpm:84,swing:0,parts:{arp:sanctumArp},drums:{}};
// Authentic answers, not transposed copies: bar eight leaves space before the loop restarts.
const answers: [Score,string,string[]][] = [
  [mines,'lead',[
    'D4! - A3 . Eb4 - F4 - . G4 F4 - Eb4 - D4 -',
    'F4 - - G4 A4 - . - G4 - F4 Eb4 D4 - - -',
    'D4 - . A3 Eb4 - F4 - G4 - A4 - C5 - Bb4 -',
    'A4 - G4 - F4 - Eb4 - D4 - - - . . A3 -']],
  [frozen_crystal,'arp',[
    'A4 C#5 E5 A4 C#5 E5 F#5 - E5 C#5 A4 - G#4 - F#4 -',
    'D4 F#4 A4 D5 A4 F#4 E4 A4 B4 C#5 B4 A4 G#4 - E4 -',
    'B3 D4 F#4 A4 F#4 D4 B3 D4 A4 B4 C#5 D5 B4 - A4 -',
    'C#4 E4 G#4 B4 C#5 - B4 G#4 F#4 - - - . . C#5 -']],
  [boss_crucible,'lead',[
    'E4! E3 G#4 E3 B4 E3 C5 E3 B4! E3 G#4 E3 F4 E3 E4 -',
    'A4! - B4 C5 B4 - A4 G#4 F4 - E4 D4 E4 - - -',
    'E4 E3 G#4 E3 A4 E3 B4 E3 C5 E3 D5 E3 E5! - B4 -',
    'C5! - B4 A4 G#4! - F4 E4 D4 F4 G#4 B4 E4! - . .']],
  [sanctum,'arp',[
    'F3 - A3 - D4 - E4 - F4 - - - A4 - - -',
    'D3 - F3 - A3 - C4 - D4 - - - F4 - - -',
    'Bb2 - D3 - G3 - A3 - Bb3 - - - D4 - - -',
    'A2 - E3 - G3 - C#4 - D4 - - - . . . .']],
];
for(const [score,key,lines] of answers)score.parts[key].push(...lines.map(bar));
export const SCORES:Record<TrackId,Score> = { mines,frozen_crystal,boss_crucible,sanctum };
export function parseDrums(raw:string) {
  const s = raw.replace(/\s/g,'');
  if (!/^[.1-9]{16}$/.test(s)) throw new RangeError('A drum bar requires 16 step symbols');
  return Float32Array.from(s,c=>c==='.' ? 0 : 0.15+(Number(c)-1)*0.85/8);
}
const pitches:Record<string,number> = {C:0,D:2,E:4,F:5,G:7,A:9,B:11};
export function noteMidi(token:string|null, transpose=0) {
  if (!token || token==='-') return NaN;
  const m = /^~?([A-G])([#b]?)(-?\d+)!?$/.exec(token);
  if (!m) throw new RangeError('Unknown pitch '+token);
  return (1+Number(m[3]))*12 + pitches[m[1]] + (m[2]==='#'?1:m[2]==='b'?-1:0) + transpose;
}
export const stepTime=(origin:number,step:number,bpm:number)=>origin+step*15/bpm;
export type NoteStep = {hz:number;accent:boolean;slide:boolean;length:number};
const compilePart = (bars:(string|null)[][]) => bars.map(row => row.map((token,i)=>{
  if (!token || token==='-') return null;
  let length=1;
  while (i+length<16 && row[i+length]==='-') length++;
  return {hz:midiToHz(noteMidi(token)),accent:token.endsWith('!'),slide:token.startsWith('~'),length};
}));
type Sequence = Record<string,(NoteStep|null)[][]>;
type Strokes = Record<string,{id:string;values:Float32Array}[]>;
const make = (s:Score) => ({
  notes:Object.fromEntries(Object.entries(s.parts).map(([k,b])=>[k,compilePart(b)])) as Sequence,
  drums:Object.fromEntries(Object.entries(s.drums).map(([k,d])=>[k,Object.entries(d)
    .map(([id,raw])=>({id,values:parseDrums(raw)}))])) as Strokes,
});
export const SEQUENCES = {mines:make(mines),frozen_crystal:make(frozen_crystal),
  boss_crucible:make(boss_crucible),sanctum:make(sanctum)};
export function humanTime(step:number, salt:number) {
  let k=Math.imul(step+1,0x45d9f3b)^Math.imul(salt,0x27d4eb2d);
  k=Math.imul(k^(k>>>16),0x85ebca6b);
  return (((k>>>0)%2001)/1000-1)*0.003;
}
