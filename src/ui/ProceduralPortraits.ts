import type { Voice } from '../lore/BossIntroScripts';
const pigment:Record<Voice,string>={
  titan:'#77e8dd',coil:'#8dcaff',sun:'#ffab58',observer:'#e6d8ac',
  surveyor:'#ffd170',apprentice:'#ff986e',relay:'#ade6ff',
};
export function portrait(canvas:HTMLCanvasElement,voice:Voice,stamp:number) {
  const c=canvas.getContext('2d');
  if(!c) return;
  const t=stamp*.001, tau=2*Math.PI;
  c.clearRect(0,0,192,192);c.save();c.scale(2,2);c.translate(48,48);
  c.strokeStyle=c.fillStyle=pigment[voice];c.lineWidth=1.5;
  const circle=(r:number,a=0,b=tau)=>{c.beginPath();c.arc(0,0,r,a,b);c.stroke();};
  const needle=(a:number,len:number)=>{
    c.save();c.rotate(a);c.fillRect(-1,-len,2,len+3);c.restore();
  };
  c.globalAlpha=.4;
  circle(44,.1,3);circle(44,3.24,6.17);
  c.globalAlpha=1;
  if(voice==='titan'){
    c.translate(0,-4);circle(32,Math.PI*.8,Math.PI*2.2);
    for(let i=-10;i<=10;i++){
      c.save();c.rotate(i*.197);c.fillRect(-.75,-29,1.5,i%5?3:7);c.restore();
    }
    needle(.65+Math.sin(t*4)*.42,23);circle(4);
    for(const side of [-1,1]){
      const lift=Math.sin(t*4)*4*side;
      c.fillRect(12*side-2,5,4,19+lift);c.fillRect(12*side-8,21+lift,16,7);
    }
    c.strokeRect(-5,8,10,22);
  }else if(voice==='sun'){
    c.rotate(t*.2);
    for(let i=0;i<3;i++) circle(8+8*i+2*Math.sin(t*4+i));
    for(let i=0;i<24;i++){c.rotate(tau/24);c.fillRect(-1,-38,2,i%2?5:10);}
  }else if(voice==='coil'){
    c.rotate(t*.7);
    for(let j=0;j<2;j++){
      c.rotate(Math.PI);c.fillRect(-5,-31,10,9);
      for(let i=0;i<3;i++){
        c.beginPath();c.ellipse(8,0,8+i*4,22+i*4,.28,0,tau);c.stroke();
      }
    }
  }else if(voice==='observer'){
    for(let i=-13;i<=13;i++){
      const h=3+Math.abs(Math.sin(t*6+i*.47)*Math.cos(i*.25)*24);
      c.fillRect(i*2.8,-h,1.6,2*h);
    }
  }else if(voice==='surveyor'||voice==='apprentice'){
    circle(28,Math.PI,tau);c.fillRect(-33,-1,66,4);c.strokeRect(-18,4,36,20);
    c.fillRect(-6,-21,12,12);c.globalAlpha=.7+.3*Math.sin(t*5);c.fillRect(-9,11,18,5);
    if(voice==='apprentice') for(const i of [-1,1]) c.fillRect(i*19-3,8,6,12);
  }else{
    circle(32);c.rotate(Math.sin(t)*.13);
    c.beginPath();c.moveTo(9,-25);c.lineTo(-14,3);c.lineTo(2,3);
    c.lineTo(-9,25);c.lineTo(14,-3);c.lineTo(-2,-3);c.closePath();c.fill();
  }
  c.restore();
}
