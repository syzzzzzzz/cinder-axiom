#!/usr/bin/env node
/** True tile-for-pixel survey: drive the public game API, pause before the first tick,
 * and stitch overscanned renders of that same live world. No generation or art reimplementation. */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const boss = process.argv.includes('--boss');
const dest = resolve(process.argv.slice(2).find(p => !p.startsWith('--')) ?? 'artifacts');
await mkdir(dest, { recursive: true });
const scenes = boss ? [['boss', 'BOSS_CRUCIBLE', 'FOUNDRY', 'ALCHEMICAL CRUCIBLE']] : [
  ['aqueduct', 'ANCIENT_AQUEDUCT', 'FLOODED', 'ANCIENT AQUEDUCT'],
  ['tower', 'DISTILLATION_TOWER', 'FOUNDRY', 'DISTILLATION TOWER'],
  ['cryo', 'CRYO_VAULT', 'FROZEN_VAULT', 'CRYO VAULT'],
  ['prism', 'PRISM_SANCTUM', 'CRYSTAL_HALL', 'PRISM SANCTUM'],
];
const paths = [process.env.CHROMIUM_PATH, chromium.executablePath(), '/usr/bin/chromium'].filter(Boolean);
let executablePath;
for (const p of paths) {
  try { await access(p); executablePath = p; break; } catch { /* Try standard system browser. */ }
}
assert.ok(executablePath, 'Set CHROMIUM_PATH to a Chromium browser executable.');
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
let browser;
const reports = [];
try {
  await server.listen();
  browser = await chromium.launch({ executablePath, args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.waitForFunction(() => window.__GAME_API__?.spawnLandmark, null, { timeout: 90000 });
  for (const [slug, id, biome, name] of scenes) {
    const seed = (boss ? 'SURVEY-9C-' : 'SURVEY-9B-') + slug.toUpperCase();
    const { image, ...report } = await page.evaluate(async ({ id, biome, name, seed, number, boss }) => {
      const { LightField } = await import('/src/render/LightField.ts');
      const { LightFallback } = await import('/src/render/LightFallback.ts');
      const { drawSurveyLabels } = await import('/scripts/survey-labels.mjs');
      const api = window.__GAME_API__;
      api.setLightingBackend('legacy');
      await api.startRoguelike(seed, { biomeId: biome });
      if (boss) api.jumpToBoss();
      else api.spawnLandmark(id);
      api.setPaused(true);
      const { dungeon, sim } = window.__MININOITA__, t = dungeon.tower, lm = t.landmark;
      if (!boss && (!lm || lm.id !== id || t.biomeId !== biome || !t.validation.valid)) throw Error('Unvalidated or incorrect landmark: ' + id);
      const canvas = (w,h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
      const W = sim.world.width, H = sim.world.height, dst = canvas(W, H), ctx = dst.getContext('2d');
      if (W !== 1600 || H !== 960) throw Error('Wrong world dimensions');
      const tick = sim.ticks;
      let machinery, cathedral;
      if (boss) {
        const { getBossSurvey } = await import('/scripts/survey-boss.mjs');
        cathedral = getBossSurvey(dungeon);
      } else {
        const rig = dungeon.contraptions;
        if (!rig || !(rig.chains.length + rig.valves.length + rig.vats.length)) throw Error("Missing live contraption rig");
        const inside = p => p.x >= lm.x && p.y >= lm.y && p.x < lm.x+lm.width && p.y < lm.y+lm.height;
        machinery = { chains:rig.chains.length, valves:rig.valves.length, vats:rig.vats.length,
          landmarkValves:rig.valves.filter(inside).length,
          landmarkBraziers:rig.chains.filter(p => inside(p) && p.payloadType === 'BRAZIER').length };
        if (id === 'DISTILLATION_TOWER' && machinery.landmarkValves !== 4) throw Error('Tower valves: '+machinery.landmarkValves);
        if (id === 'CRYO_VAULT' && machinery.landmarkBraziers !== 3) throw Error('Vault braziers: '+machinery.landmarkBraziers);
        if (id === 'PRISM_SANCTUM' && machinery.landmarkBraziers !== 2) throw Error('Prism braziers: '+machinery.landmarkBraziers);
      }
      // Margins include surrounding torch sources. Blit only the centre of each
      // camera, so beams are not truncated at screenshot boundaries.
      const cw = 200, ch = 96, vw = 480, vh = 270, px = 140, py = 87;
      const base = canvas(vw,vh), light = canvas(vw,vh), entities = canvas(vw,vh);
      const bc = base.getContext('2d'), lc = light.getContext('2d'), ec = entities.getContext('2d');
      const field = new LightField(sim.world,sim.particles);
      field.resize(vw,vh);
      const fallback = new LightFallback(lc,field);
      const pixels = new ImageData(new Uint8ClampedArray(field.albedo.buffer), vw,vh);
      for (let y = 0; y < H; y += ch) for (let x = 0; x < W; x += cw) {
        const ox = Math.max(0,Math.min(W-vw,x-px)), oy = Math.max(0,Math.min(H-vh,y-py));
        const sx = x-ox, sy = y-oy;
        dungeon.camera.x = ox; dungeon.camera.y = oy;
        field.refresh(ox,oy);
        field.localAmbient(t.landmark);
        dungeon.light(field);
        bc.putImageData(pixels,0,0);
        ctx.drawImage(base,sx,sy,cw,ch,x,y,cw,ch);
        fallback.draw({ mode:0, ambient:dungeon.ambient, rays:24, heat:false });
        ctx.drawImage(light,sx,sy,cw,ch,x,y,cw,ch);
        ec.clearRect(0,0,vw,vh);
        dungeon.draw(ec,false,tick,ox,oy);
        ctx.drawImage(entities,sx,sy,cw,ch,x,y,cw,ch);
      }
      if (boss) {
        const { drawBossLabels } = await import('/scripts/survey-boss.mjs');
        drawBossLabels(ctx, cathedral, seed);
      } else drawSurveyLabels(ctx, { name, number, seed, biome, landmark:lm, start:t.spawn, end:t.exit, secret:t.secret });
      return { image:dst.toDataURL('image/png').split(',')[1], seed, biome, landmark:lm, attempts:t.attempts,
        width:W,height:H,tick,machinery,cathedral,validation:t.validation, start:t.spawn,exit:t.exit,secret:t.secret,
        source:(boss ? 'Live depth-4 boss cathedral' : 'Live seeded macro tower')+
          '; one pixel per world cell; production terrain, compatibility lighting, entity overlays.' };
    }, { id, biome, name, seed, boss, number: reports.length + 1 });
    const bytes = Buffer.from(image, 'base64'), filename = 'phase9-map-' + slug + '.png';
    assert.equal(bytes.readUInt32BE(16),1600); assert.equal(bytes.readUInt32BE(20),960);
    await writeFile(join(dest,filename),bytes);
    reports.push({ ...report, filename, sha256:createHash('sha256').update(bytes).digest('hex') });
    console.log(filename, bytes.length, report.attempts);
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(dest,boss ? 'phase9-boss-panorama-manifest.json' : 'phase9-panorama-manifest.json'),JSON.stringify(reports,null,2)+'\n');
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
