import { surveyPin } from './survey-labels.mjs';
export function drawBossLabels(c, scene, seed) {
  const { prep, supply, anchors, body, portals } = scene;
  c.save();
  const pin = (p, name, ink, dx, dy) => surveyPin(c,p,name,ink,dx,dy);
  pin(prep,'PREPARATION GALLERY','#a0f0c3',38,-45);
  if (supply) pin(supply,'SUPPLY','#a0f0c3',35,31);
  scene.gates.forEach((r,i) => pin({x:r.x+r.width/2,y:r.y+r.height/2},
    i ? 'CRYO GATE' : 'WATER GATE',i ? '#9aede6' : '#a0cbf7',i ? 32 : -32,-28));
  const ds = [[-34,-34],[16,-63],[40,-32]];
  anchors.forEach((p,i)=>pin(p,'A'+(i+1), '#ffce80',...ds[i]));
  pin(body,'CRUCIBLE','#ffac88',76,54);
  portals.forEach((p,i)=>pin(p,i?'ABYSS  /  INACTIVE':'RETURN  /  INACTIVE','#a9bfe0',i?40:-40,-38));
  c.fillStyle='rgba(9,16,28,0.90)';c.fillRect(0,0,1600,42);c.fillRect(0,930,1600,30);
  c.fillStyle='#f4ce76';c.fillRect(20,11,3,21);c.font='bold 16px monospace';c.textBaseline='middle';
  c.fillText('MININOITA  /  THE ALCHEMICAL CRUCIBLE',34,23);
  c.textAlign='right';c.font='12px monospace';c.fillStyle='#a7b8c9';c.fillText('FIELD SURVEY     DEPTH 04',1578,23);
  c.textAlign='left';c.fillStyle='#bcc9d8';c.fillText('SEED  '+seed+'     /     PRE-ENCOUNTER',22,946);
  c.textAlign='right';c.fillText('1600 × 960 PX    ·    1:1    /    PORTALS UNLOCK AFTER VICTORY',1578,946);
  c.restore();
}

export function getBossSurvey(dungeon) {
  const t = dungeon.tower, b = dungeon.boss?.snapshot(), cathedral = t?.cathedral;
  if (!cathedral || dungeon.run.floor !== 4 || !b || b.anchors.length !== 3) {
    throw Error('Expected live depth-4 cathedral and three solver-owned anchors');
  }
  if (b.x !== 800 || b.y !== 520 || b.hp !== 1200 || b.shellHp !== 300) {
    throw Error('Boss not in its pristine pre-encounter state');
  }
  const center = p => ({ x:p.x + p.width/2, y:p.y + p.height/2 });
  const portals = [cathedral.portals.victory,cathedral.portals.abyss].map(center);
  return { prep:t.spawn, prepBounds:t.rooms[0], supply:cathedral.station, gates:cathedral.gates,
    anchors:b.anchors.map(({x,y,hp}) => ({x,y,hp})),
    body:{x:b.x,y:b.y}, hp:b.hp,shellHp:b.shellHp, portals, portalsActive:false };
}
