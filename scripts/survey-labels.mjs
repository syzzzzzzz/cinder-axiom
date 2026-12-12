/** Cartographic overlays only: all pixels under these labels come from the running game. */
export function drawSurveyLabels(c, { name, number, seed, biome, landmark:l, start, end, secret }) {
  const W = c.canvas.width, H = c.canvas.height;
  c.save();
  const gold='#f4ce76';
  // Thin destination leader; keep callouts inside their own room.
  const pin = (...args) => surveyPin(c,...args);
  c.strokeStyle=gold;c.lineWidth=2;
  for(const [x,y,h,v] of [[l.x,l.y,1,1],[l.x+l.width-1,l.y,-1,1],
    [l.x,l.y+l.height-1,1,-1],[l.x+l.width-1,l.y+l.height-1,-1,-1]]) {
    c.beginPath();c.moveTo(x+h*26,y+v*2);c.lineTo(x+h*2,y+v*2);c.lineTo(x+h*2,y+v*26);c.stroke();
  }
  pin({x:l.x+2,y:l.y+2},'LANDMARK',gold,30,21);
  pin(start,'START','#a0f0c3',start.x>1300?-32:32,-28);
  pin({x:end.x+end.width/2,y:end.y+end.height/2},'EXIT','#bcd8ff',end.x>1300?-32:32,-28);
  pin(secret,'SECRET','#f2a6ce',secret.x>1300?-32:32,-30);
  // Header and footer are confined to the exterior bedrock bands.
  c.fillStyle='rgba(9,16,28,0.87)';c.fillRect(0,0,W,42);c.fillRect(0,H-30,W,30);
  c.fillStyle=gold;c.fillRect(20,11,3,21);c.font='bold 16px monospace';c.fillText('MININOITA  /  '+name,34,23);
  c.textAlign='right';c.fillStyle='#a7b8c9';c.font='12px monospace';
  c.fillText('FIELD SURVEY     '+String(number).padStart(2,'0')+' / 04',W-22,23);
  c.textAlign='left';c.fillStyle='#bcc9d8';c.fillText('SEED  '+seed+'     /     '+biome,22,H-14);
  c.textAlign='right';c.fillText('1600 × 960 PX    ·    1:1    /    4 × 3 ROOMS',W-22,H-14);
  c.restore();
}

export function surveyPin(c,p,text,color,dx,dy) {
    const x=Math.floor(p.x), y=Math.floor(p.y), left=dx<0;
    c.font='bold 13px monospace';
    const w=c.measureText(text).width+14, ex=x+dx, ey=y+dy, px=left?ex-w:ex;
    c.strokeStyle='#0b1322'; c.lineWidth=3;
    const line=()=>{c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);c.stroke();};
    line(); c.strokeStyle=color;c.lineWidth=1;line();
    c.fillStyle='#101b2b';c.fillRect(px,ey-11,w,22);
    c.strokeStyle=color;c.strokeRect(px+0.5,ey-10.5,w-1,21);
    c.fillStyle=color;c.textBaseline='middle';c.fillText(text,px+7,ey);
    c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.stroke();
    c.fillRect(x-1,y-1,2,2);
  }
