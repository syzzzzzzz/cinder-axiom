import type { Scene } from '../lore/BossIntroScripts';
import type { DramaBoss } from '../gameplay/bosses/BossDramaScript';

const key='cinder.intros.v1';
type StorageLike=Pick<Storage,'getItem'|'setItem'>;
export class IntroMemory {
  private ids=new Set<string>();
  auto=true;
  constructor(private storage?:StorageLike) {
    try {
      const saved=JSON.parse(storage?.getItem(key)??'null');
      if(Array.isArray(saved?.ids)) this.ids=new Set(saved.ids);
      this.auto=saved?.auto!==false;
    }catch{ /* The session still remembers watched scenes without storage. */ }
  }
  skip(id:DramaBoss){return this.auto && this.ids.has(id);}
  remember(id:DramaBoss){this.ids.add(id);this.save();}
  toggle(value:boolean){this.auto=value;this.save();}
  private save(){
    try{this.storage?.setItem(key,JSON.stringify({auto:this.auto,ids:[...this.ids]}));}catch{/* session only */}
  }
}

// Presentation clock only. No simulation objects, timers or input state are checkpointed.
export class DialogueDirector {
  index=0;
  visible=0;
  done=false;
  private start:number;
  private since:number;
  constructor(public scene:Scene,now:number,private intro=false) {
    this.start=now;this.since=now+(intro?600:0);
  }
  get current(){return this.scene.lines[this.index];}
  get text(){return this.current.text.slice(0,this.visible);}
  get complete(){return this.visible===this.current.text.length;}
  focus(now:number){
    const x=Math.max(0,Math.min(1,(now-this.start)/600,(this.start+5400-now)/480));
    return this.intro&&!this.done?x*x*(3-2*x):0;
  }
  tick(now:number){
    if(this.done) return;
    if(this.intro && now-this.start>=5400) return this.skip();
    const age=Math.max(0,now-this.since);
    const ms=this.intro?(this.index?2600:2200):Math.max(3000,this.current.text.length*48+1600);
    if(age>=ms) return this.next(now);
    const step=Math.min(43,(ms-850)/this.current.text.length);
    this.visible=Math.max(this.visible,Math.min(this.current.text.length,Math.floor(age/step)));
  }
  advance(now:number) {
    if(this.done) return;
    if(this.complete) this.next(now);
    else this.visible=this.current.text.length;
  }
  private next(now:number){
    if(this.index===this.scene.lines.length-1) return this.skip();
    this.index++;this.visible=0;this.since=now;
  }
  skip(){this.done=true;}
}

let focus:{x:number;y:number;director:DialogueDirector}|undefined;
export function trackIntro(director?:DialogueDirector,x=0,y=0){
  focus=director?{director,x,y}:undefined;
}
export const inIntro=()=>!!focus && !focus.director.done;
export function cameraFocus(axis:'x'|'y',origin:number,size:number,now:number){
  if(!focus) return origin;
  const target=focus[axis]-size*(axis==='x'?.5:.45);
  return origin+(target-origin)*focus.director.focus(now);
}
