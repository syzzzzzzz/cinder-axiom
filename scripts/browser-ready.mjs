// Use the harness' real clock. The page clock is paused in several gesture/physics fixtures.
import { setTimeout as wait } from 'node:timers/promises';

export async function waitForGame(page, timeout = 45000) {
  const deadline = Date.now() + timeout;
  do {
    if (await page.evaluate(() => !!window.__GAME_API__)) return;
    await wait(85);
  } while (Date.now() < deadline);
  throw Error('Production game did not initialize: ' + page.url());
}
