#!/usr/bin/env node
/** Export the game's real floor-one simulation, crop, lighting and entity overlay
 * in a compact format for the optional native GLES regression capture. */
const {mkdirSync,writeFileSync}=require('node:fs');
const path=require('node:path');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {LightField}=require('../.test-build/render/LightField');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const dest=path.resolve(process.argv[2]||'artifacts/visual-frames');
const seed=process.argv[3]||'MININOITA-5B';
const sim=new SimulationEngine(),dungeon=new DungeonLab(sim,new WizardLab());
dungeon.start(seed,{large:true});
const crystal=process.argv.includes('--crystal');
if(crystal){dungeon.camera.setViewport(426,240);dungeon.jump(7,'CRYSTAL_HALL',[]);}
const ambient=dungeon.ambient,flight=process.argv.includes('--flight');
for(let tick=0;tick<(flight?205:90);tick++){
 if(crystal && tick===75){
  const w=dungeon.wizard;
  w.wands.configure(0,'NONE','FIREBALL');w.wands.select(0);
  w.aimX=w.player.x+160;w.aimY=w.player.y-10;w.fireTap=true;
 }
 if(flight){
  dungeon.wizard.input.right=true;
  dungeon.wizard.input.thrust=(tick>=32&&tick<62)||(tick>=95&&tick<135)||tick>=178;
 }
 dungeon.updateWindow();sim.step();dungeon.step();
}
const field=new LightField(sim.world,sim.particles);
if(crystal)field.resize(dungeon.camera.width,dungeon.camera.height);
const views=crystal?[['crystal',dungeon.camera.x,dungeon.camera.y]]:flight?[['flight',dungeon.camera.x,dungeon.camera.y]]:[['entry',0,0],['galleries',105,122]];
for(const [name,x,y] of views){
 const out=path.join(dest,name);
 mkdirSync(out,{recursive:true});
 dungeon.camera.x=x;dungeon.camera.y=y;
 field.refresh(x,y);dungeon.light(field);
 const commands=[],stack=[];
 let ox=0,oy=0,sx=1,sy=1,points=[],ellipse=null;
 const overlay={fillStyle:'#000000',fillRect(x,y,w,h){commands.push(['rect',this.fillStyle,x*sx+ox,y*sy+oy,w*sx,h*sy]);},
  clearRect(){},save(){stack.push([ox,oy,sx,sy]);},restore(){[ox,oy,sx,sy]=stack.pop();},translate(x,y){ox+=x*sx;oy+=y*sy;},
  scale(x,y){sx*=x;sy*=y;},ellipse(x,y,rx,ry){ellipse=[x*sx+ox,y*sy+oy,rx*sx,ry*sy];},stroke(){if(ellipse)commands.push(['ellipse',this.strokeStyle,...ellipse]);},beginPath(){points=[];ellipse=null;},moveTo(x,y){points.push([x+ox,y+oy]);},lineTo(x,y){points.push([x+ox,y+oy]);},
  closePath(){},fill(){commands.push(['polygon',this.fillStyle,...points]);},fillText(){}};
 dungeon.draw(overlay,false,sim.ticks);
 writeFileSync(path.join(out,'albedo.rgba'),field.albedo);
 writeFileSync(path.join(out,'meta.rgba'),field.meta);
 writeFileSync(path.join(out,'scene.json'),JSON.stringify({name,seed,width:field.width,height:field.height,depth:dungeon.run.floor,biome:dungeon.run.biomeId,ambient,ox:x,oy:y,tick:sim.ticks,commands,
  fireballs:crystal?dungeon.wizard.wands.moving.filter(s=>s.p==='FIREBALL').map(({x,y,vx,vy})=>({x,y,vx,vy})):[],bounds:Array.from(field.bounds),pointCount:field.pointCount??0,pointPos:Array.from(field.pointPositions??[]),pointColor:Array.from(field.pointColors??[])}));
}
