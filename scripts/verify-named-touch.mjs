import assert from 'node:assert/strict';

// Compact landscape has one existing contextual button, not a second comparison card.
// Check visible ink (not merely aria/textContent of a hidden node) and follow that exact control to inventory.
export async function verifyNamedTouch(page, step) {
  const selector = '#touch-controls[data-compact="true"] [data-touch-id=interact][data-field=gear]';
  const expected = '交变磁通线圈';
  const before = await page.evaluate(({selector,expected}) => {
    const d = window.__MININOITA__.dungeon, node = document.querySelector(selector);
    if (!node) return { error:'No compact gear action',
      text:document.querySelector('[data-touch-id=interact]')?.innerText };
    const box = node.getBoundingClientRect();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    const text = node.innerText;
    const walker = document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
    const ink = [];
    while (walker.nextNode()) {
      const textNode = walker.currentNode, start = textNode.textContent.indexOf(expected);
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(textNode,start); range.setEnd(textNode,start+expected.length);
      for (const rect of range.getClientRects())
        ink.push(rect.width>0 && rect.height>0 && rect.x>=0 && rect.right<=innerWidth &&
          rect.y>=0 && rect.bottom<=innerHeight);
    }
    return { id:node.dataset.lootId,text,aria:node.getAttribute('aria-label'),ink,
      present:d.gear.items.includes(window.letteringTarget), count:d.run.parts?.counts.flux ?? 0,
      tappable:node.contains(document.elementFromPoint(x,y)),x,y };
  }, {selector,expected});
  assert.ok(!before.error,JSON.stringify(before));
  assert.ok(before.id && before.text.includes(expected) && before.aria?.includes(expected),JSON.stringify(before));
  assert.ok(before.ink.length && before.ink.every(Boolean) && before.tappable && before.present,JSON.stringify(before));
  await page.touchscreen.tap(before.x,before.y); await step(3);
  const after = await page.evaluate(() => {
    const d = window.__MININOITA__.dungeon;
    return { present:d.gear.items.includes(window.letteringTarget), count:d.run.parts?.counts.flux ?? 0 };
  });
  assert.deepEqual(after,{present:false,count:before.count+1});
  return {id:before.id,item:expected,received:after.count-before.count};
}
