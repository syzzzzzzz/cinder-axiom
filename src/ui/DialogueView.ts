import { english } from '../i18n/locale';
import { bossIntro,type Scene,type Voice } from '../lore/BossIntroScripts';
import { speaker,type DramaBoss } from '../gameplay/bosses/BossDramaScript';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { PhysicalBoss } from '../gameplay/PhysicalBoss';
import { portrait } from './ProceduralPortraits';
import { DialogueDirector,IntroMemory,trackIntro } from './DialogueDirector';
import { reducedMotion } from './MotionPreference';
import './dialogue.css';

let memory:IntroMemory;
let cancel:(()=>void)|undefined;
let syllable:(pitch:number,metal:boolean)=>void;
const pitch:Record<Voice,number>={coil:264,sun:169,titan:114,observer:444,relay:330,apprentice:390,surveyor:298};

export function setupDialogue(play:typeof syllable){
  syllable=play;
  try{memory=new IntroMemory(localStorage);}catch{memory=new IntroMemory();}
  const boxes:HTMLInputElement[]=[];
  for(const target of ['visualPrefsMain','visualPrefsPause']){
    const label=document.createElement('label'),box=document.createElement('input');
    box.id=boxes.length?'skipSeenPause':'skipSeenBoss';box.type='checkbox';box.checked=memory.auto;
    boxes.push(box);
    box.onchange=()=>{memory.toggle(box.checked);for(const b of boxes)b.checked=memory.auto;};
    label.append(box,english?' Skip previously seen boss intros':' 自动略过已看过的 Boss 开场');
    document.getElementById(target)?.append(label);
  }
}

const keywords=/(居里点|静水压|法则重构|磁场反转|Curie point|Hydrostatic pressure|Law reconstruction|锚链|六场)/i;
function lettering(el:HTMLElement,text:string){
  el.replaceChildren(...text.split(keywords).map((word,i)=>{
    if(!(i%2)) return document.createTextNode(word);
    const span=document.createElement('mark');span.textContent=word;return span;
  }));
}

export function present(scene:Scene,after:()=>void,boss?:{id:DramaBoss;x:number;y:number}){
  cancel?.();
  const dialog=document.createElement('dialog');
  dialog.id='storyScene';
  dialog.setAttribute('aria-label',scene.heading||(english?'Epilogue':'终章'));
  const director=new DialogueDirector(scene,performance.now(),!!boss);
  if(boss) trackIntro(director,boss.x,boss.y);
  const node=<K extends keyof HTMLElementTagNameMap>(tag:K,host:HTMLElement,txt='')=>{
    const n=document.createElement(tag);n.textContent=txt;host.append(n);return n;
  };
  if(boss){
    const title=node('header',dialog);
    node('small',title,scene.subtitle);node('h2',title,scene.heading);node('div',title,scene.hint);
    document.body.classList.add('boss-intro');
  }
  const strip=node('section',dialog),face=node('canvas',strip);
  face.width=face.height=192;face.setAttribute('aria-hidden','true');
  const content=node('div',strip),name=node('strong',content),words=node('p',content);
  const counter=node('small',strip),skip=node('button',dialog,english?'SKIP  »':'跳过  »');
  skip.type='button';skip.id='skipStory';
  document.body.append(dialog);dialog.showModal();
  let handle=0,last='',lastTone=-Infinity,previous=-1,ended=false;
  function close(watched=true){
    if(ended) return;
    ended=true;cancelAnimationFrame(handle);cancel=undefined;
    if(boss && watched) memory.remember(boss.id);
    trackIntro();document.body.classList.remove('boss-intro');
    window.removeEventListener('keydown',key,true);
    dialog.close();dialog.remove();
    document.dispatchEvent(new Event('cinder:cast-entry'));after();
  }
  cancel=()=>close(false);
  function update(now:number){
    if(director.done){close();return;}
    const {current:s,index,text}=director;
    if(index!==previous) {
      previous=index;name.textContent=s.name;words.setAttribute('aria-label',s.text);
      counter.textContent=(index+1)+' / '+scene.lines.length+'  ▸';
    }
    if(last!==text){
      lettering(words,text);last=text;
      if(!director.complete && now-lastTone>=92 && /[\p{L}\p{N}]/u.test(text.slice(-1))){
        syllable?.(pitch[s.voice]*(1+(text.length%4)*.046),s.voice==='titan'||s.voice==='coil');
        lastTone=now;
      }
    }
    portrait(face,s.voice,reducedMotion()?0:now);
  }
  function frame(now:number){
    director.tick(now);update(now);
    if(!ended) handle=requestAnimationFrame(frame);
  }
  function act(skipAll:boolean) {
    const now=performance.now();
    if(skipAll) director.skip();else director.advance(now);
    update(now);
  }
  function key(ev:KeyboardEvent){
    ev.stopImmediatePropagation();ev.preventDefault();
    if(!ev.repeat && ['Space','Enter','NumpadEnter','Escape'].includes(ev.code)) act(ev.code==='Escape');
  }
  window.addEventListener('keydown',key,true);
  dialog.oncancel=ev=>{ev.preventDefault();act(true);};
  dialog.onclick=ev=>{ev.stopPropagation();act(ev.target===skip);};
  dialog.onpointerdown=ev=>ev.stopPropagation();
  frame(performance.now());
}

export function showIntro(d:DungeonLab,restore:boolean){
  cancel?.();
  const b=d.boss;
  if(!b || restore || b.dead) return;
  const id=speaker(b instanceof PhysicalBoss,b.variantId);
  if(memory.skip(id)) return;
  const {x,y}=b.snapshot();
  d.wizard.stop();
  present(bossIntro(id,d.run.floor,english),()=>d.wizard.resetCast(),{id,x,y});
}
