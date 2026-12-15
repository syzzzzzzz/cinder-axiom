// Production input/render paths with a real headless browser; no UI simulator or screenshots as substitutes.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
import tools from './audio-browser.cjs';

const dist = process.env.FIRST_HOUR_DIST;
const address = { host: '127.0.0.1', port: 0 };
const stage = dist ? await preview({ build: { outDir: dist }, preview: address })
  : await createServer({ logLevel: 'error', server: { ...address, hmr: false } });
if (!dist) await stage.listen();
const browser = await chromium.launch({
  executablePath: tools.audioBrowser(chromium),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const result = [];
try {
  for (const [width, height, mobile] of [[1280, 800, false], [915, 412, true], [390, 844, true]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    if (!mobile) {
      // A fine-pointer desktop may still return a nonzero maxTouchPoints, typically from a virtual module.
      await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 }));
    }
    await page.goto(stage.resolvedUrls.local[0] + '?skipBench=1&touch=1');
    await page.waitForFunction(() => !!window.__GAME_API__);
    await page.evaluate(async () => {
      const api = window.__GAME_API__;
      api.setLightingBackend('legacy');
      await api.startRoguelike('FIRST-HOUR-UI', { biomeId: 'CORROSIVE', starterKit: 'oil', chooseKit: false });
      api.setPaused(true);
    });
    await page.waitForFunction(() => {
      const map = document.querySelector('#tacticalMap');
      return map.getContext('2d').getImageData(0, 0, 1, 1).data[3] === 255;
    });
    assert.match(await page.title(), /^熔序 \/ Cinder Axiom/);
    assert.equal(await page.locator('#touch-controls').isVisible(), mobile);
    for (const selector of ['#playheadFps', '.camera-clock', '#depthGradientHUD', '#events', '#profilerHUD']) {
      assert.equal(await page.locator(selector).isVisible(), false, selector);
    }
    const raster = await page.locator('#tacticalMap').evaluate(canvas => {
      const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let floor = 0, wall = 0, fog = 0, exit = 0, vault = 0, white = 0;
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
        if (r >= 106 && r <= 160 && g >= 130 && g <= 183 && b >= 141 && b <= 190) floor++;
        if (r === 39 && g === 47 && b === 64) wall++;
        if (r === 12 && g === 17 && b === 29) fog++;
        if (r === 164 && g === 255 && b === 204) exit++;
        if (r === 255 && g === 184 && b === 115) vault++;
        if (r === 255 && g === 255 && b === 255) white++;
      }
      return { floor, wall, fog, exit, vault, white };
    });
    assert.ok(raster.floor > 10 && raster.wall > 10 && raster.fog > 10 && raster.exit > 4 && raster.vault > 4 && raster.white >= 4,
      JSON.stringify(raster));
    const discover = await page.evaluate(() => {
      const api = window.__GAME_API__, { sim, wizard } = window.__MININOITA__;
      const x = 208, y = 156, w = wizard.wands, slot = w.selected;
      api.paintWorldLine('AIR', x - 24, y, x + 45, y, 4);
      const fixture = {
        lens: api.paintWorldLine('PRISM_CRYSTAL', x, y, x, y, 0),
        carrier: w.setRig(slot, { ...w.slots[slot].rig, CHASSIS: 'prism' }),
      };
      if (!fixture.lens || !fixture.carrier) throw new Error(JSON.stringify(fixture));
      w.clearProgram(slot);
      const compact = document.querySelector('#touch-controls[data-mode=play][data-compact=true]');
      const cue = document.querySelector('#mobileDepthCue:not([hidden]),#onboarding:not([hidden])');
      const wasHidden = document.querySelector('#discoveryToast').hidden;
      w.step(sim, x - 24, y + .5, x, y + .5, true);
      return { wasHidden, rays: w.lastPrismRays.filter(r => r.depth === 1).length,
        saved: !!api.getCompendium().unlocked.L01, cue: compact && cue?.id,
        toast: document.querySelector('#discoveryToast').textContent };

    });
    assert.equal(discover.rays, 3);
    assert.ok(discover.saved, JSON.stringify(discover));
    assert.ok(discover.wasHidden, 'another notice preempted the isolated prism fixture');
    const toast = page.locator('#discoveryToast');
    if (discover.cue) {
      assert.equal(discover.toast, '');
      assert.equal(await toast.isVisible(), false);
    } else {
      assert.match(await toast.innerText(), /棱镜三裂/);
      const toastBox = await toast.boundingBox();
      const noOverlap = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x ||
        a.y + a.height <= b.y || b.y + b.height <= a.y;
      const mapBox = await page.locator('#tacticalMapDock').boundingBox();
      const hpBox = await page.locator('#wizardHUD').boundingBox();
      assert.ok(toastBox && mapBox && hpBox && noOverlap(toastBox, mapBox) && noOverlap(toastBox, hpBox),
        JSON.stringify({ toastBox, mapBox, hpBox }));
      assert.equal(await toast.evaluate(n => getComputedStyle(n).pointerEvents), 'none');
    }
    if (!mobile) {
      await page.keyboard.press('Escape');
      const setting = page.locator('#touch-settings');
      await setting.locator('summary').click();
      await setting.locator('select').first().selectOption('on');
      await page.getByRole('button', { name: '继续游玩' }).click();
      await page.locator('#touch-controls').waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await setting.locator('select').first().selectOption('auto');
      await page.getByRole('button', { name: '继续游玩' }).click();
      await page.locator('#touch-controls').waitFor({ state: 'hidden' });
      await page.keyboard.press('F1');
      await page.locator('.camera-clock').waitFor({ state: 'visible' });
    }
    // Death fixture only: the actual frame loop produces and lays out the report.
    await page.evaluate(() => {
      window.__MININOITA__.wizard.player.hp = 0;
      window.__GAME_API__.stepTicks(1);
    });
    const death = page.locator('#hubDeath');
    await death.waitFor({ state: 'visible' });
    assert.match(await death.innerText(), /本次探险结束/);
    assert.doesNotMatch(await page.locator('body').innerText(), /mininoita|重开训练/i);
    for (const selector of ['#playheadFps', '.camera-clock', '#depthGradientHUD', '#profilerHUD']) {
      assert.equal(await page.locator(selector).isVisible(), false, selector);
    }
    assert.deepEqual(errors, []);
    const row = { width, height, mobile, raster, discover, deathClean: true, errors };
    result.push(row);
    console.log(JSON.stringify(row));
    await context.close();
  }
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(result, null, 2) + '\n');
} finally {
  await browser.close();
  if (dist) await new Promise(resolve => stage.httpServer.close(resolve));
  else await stage.close();
}
