// Browser regression: isolate the production four-pin GPU gather/async readback from the world renderer.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.route('**/verify-blank', r => r.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/verify-blank');
  const rows = await page.evaluate(async () => {
    const { ProbePhotometer } = await import('/src/render/ProbePhotometer.ts');
    const g = document.querySelector('canvas').getContext('webgl2');
    const tex = (a) => {
      const t = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, t);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 2, 2, 0, g.RGBA, g.UNSIGNED_BYTE, Uint8Array.from(a));
      return t;
    };
    const legacy = tex([0,0,255,255, 0,0,0,255, 255,0,0,255, 0,0,0,255]);
    const rc = tex([0,0,0,255, 255,255,255,255, 0,0,0,255, 0,255,0,255]);
    const m = new ProbePhotometer(g);
    const pins = [[10,20],[11,20],[10,21],[11,21]].map(([x,y],i) => ({x,y,id:i+1,generation:7}));
    m.submit(pins, 51, 99, 10, 20, 2, 2, legacy, rc, 2, .5);
    const data = [];
    for (let i=0; i<120 && !data.length; i++) {
      await new Promise(requestAnimationFrame);
      m.poll(53, (...r) => data.push(r));
    }
    m.dispose();
    if (g.getError() !== g.NO_ERROR) throw Error('WebGL error during probe gather');
    return data;
  });
  assert.equal(rows.length, 4);
  for (const [i, expected] of [.2126*4, .7152, .0722*4, 1].entries()) {
    const [id,generation,tick,measured,at,frame,green] = rows[i];
    assert.deepEqual([id,generation,tick,at,frame],[i+1,7,51,53,99]);
    assert.ok(Math.abs(measured-expected)<.001, `expected ${expected}, measured ${measured}`);
    assert.ok(Math.abs(green-[0,1,0,1/3][i])<=1/255);
  }
  console.log(JSON.stringify({ renderer: 'SwiftShader requested (software color regression, not timing)',
    splitUVOrigin: 'world top-left', rows }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
