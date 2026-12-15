import { CRYO_GEL, OIL, WATER } from '../core/materials';
import type { SpaceId } from '../audio/SpaceDSP';
import type { GameSession } from './GameSession';
import type { SoundEngine } from '../audio/SoundEngine';
import type { SensoryKind } from './SensoryDirector';

export function createAudioEnvironment(session: GameSession, sound: SoundEngine,
  hazard: (kind: SensoryKind, x: number, y: number) => void) {
  let lastFlash: object | null = null, lastBreak: object | null = null;
  let wasProtected = false, lastX = NaN, stride = 0;
  function submerged() {
    const p = session.wizard.player, w = session.sim.world;
    const x = Math.floor(p.x + p.width / 2), y = Math.floor(p.y + p.height * 0.32);
    if (x < 0 || y < 0 || x >= w.width || y + 2 >= w.height) return false;
    const i = y * w.width + x, m = w.mat[i], lower = w.mat[i + w.width * 2];
    return wet(m) && wet(lower);
  }
  function wet(material: number) {
    return material === WATER || material === OIL || material === CRYO_GEL;
  }
  function listener() {
    const camera = session.isDungeon() ? session.dungeon.camera : session.menuCamera;
    const p = session.wizard.player, live = session.isWizard() && !p.dead;
    sound.setListener(live ? p.x+p.width/2 : camera.x+camera.width/2,
      live ? p.y+p.height/2 : camera.y+camera.height/2,camera.width,live);
    sound.setAcousticWorld(session.sim.world);
  }
  function nearbyBoss() {
    const {boss,tower} = session.dungeon, p = session.wizard.player;
    if (!session.isDungeon() || !boss || boss.dead || p.dead || Math.hypot(p.x-boss.x,p.y-boss.y)>=260) return;
    if (tower?.rooms.length && !tower.rooms.some(r => p.x >= r.x && p.y >= r.y && p.x < r.x+r.width &&
      p.y < r.y+r.height && boss.x >= r.x && boss.y >= r.y && boss.x < r.x+r.width && boss.y < r.y+r.height)) return;
    return boss;
  }
  function scene(rest: boolean, running: boolean, underwaterOverride?: boolean) {
    const d = session.dungeon, p = session.wizard.player, rogue = session.isDungeon();
    const space: SpaceId = !rogue ? 'TIGHT_TUNNEL' : rest ? 'SANCTUM' : nearbyBoss() ? 'CATHEDRAL_HALL' :
      (d.tower?.biomeId ?? d.run.biomeId);
    sound.mixer.setSpace(space);
    const underwater = underwaterOverride ?? (session.isWizard() && submerged());
    sound.mixer.setUnderwater(underwater);
    sound.mixer.setTension(Boolean(rogue && !p.dead && (p.heartbeat > 0 || p.hp <= p.maxHp * .15)));
    let best = Infinity, x = 0, y = 0;
    if (rogue && running && d.contraptions) {
      for (const valve of d.contraptions.valves) {
        if (valve.state !== 'SPRAYING') continue;
        const distance = (valve.x - p.x) ** 2 + (valve.y - p.y) ** 2;
        if (distance < best) { best = distance; x = valve.x; y = valve.y; }
      }
    }
    sound.setValve(x,y,best < 240 ** 2);
    const v = session.viewport, live = session.isWizard() && !p.dead;
    const cx = live ? p.x+p.width/2 : v.x+v.width/2, cy = live ? p.y+p.height/2 : v.y+v.height/2;
    const flow = session.sim.airflow;
    let peak = 0, wx = cx, wy = cy;
    if (running) for (let dx=-24; dx<=24; dx+=24) for (let dy=-24; dy<=24; dy+=24) {
      const x=cx+dx,y=cy+dy, speed=Math.hypot(flow.velocityX(x,y),flow.velocityY(x,y));
      if (speed>peak) {peak=speed; wx=x; wy=y;}
    }
    sound.setWind(wx,wy,Math.min(1,Math.max(0,(peak-.35)/6)),running);
    return underwater;
  }
  function physics() {
    const field = session.sim.atmosphere, flash = field.lastBackdraft, burst = field.steam.lastBreak;
    if (flash !== lastFlash) {
      lastFlash = flash;
      if (flash) hazard('backdraft',flash.x,flash.y);
    }
    if (burst !== lastBreak) {
      lastBreak = burst;
      if (burst) hazard('pressure',burst.x,burst.y);
    }
  }
  function movement() {
    const p = session.wizard.player;
    const protectedNow = p.heartbeat > 0;
    if (protectedNow && !wasProtected) {
      session.dungeon.juice.impact('blast',p.x,p.y,20);
      sound.hitStop(p.x,p.y);
    }
    wasProtected = protectedNow;
    // Contact distance drives footfalls. Neither idling against a wall nor a stalled RAF can tick.
    const dx = Math.abs(p.x - lastX);
    lastX = p.x;
    if (!p.grounded || p.rolling || !(dx > .15 && dx <= 3)) { stride = 0; return; }
    stride += dx;
    if (stride >= 22) {
      stride -= 22;
      sound.element('footstep',p.x,p.y+p.height);
    }
  }
  return {listener,scene,nearbyBoss,physics,movement,reset() {
    lastFlash = lastBreak = null; wasProtected = false; lastX = NaN; stride = 0;
  }};
}
