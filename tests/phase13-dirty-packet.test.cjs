const assert = require('node:assert/strict');
const test = require('node:test');
const { DirtyChunkManager } = require('../.test-build/core/DirtyChunkManager');

test('fused movement wake is identical to two original touches across arbitrary schedules', () => {
  const w = 135, h = 91;
  const a = new DirtyChunkManager(w,h), b = new DirtyChunkManager(w,h);
  let seed = 0x136A4D0D;
  const next = () => seed = (Math.imul(seed,1664525) + 1013904223)>>>0;
  for (let i=0; i<1000; i++) {
    const x=next()%w, y=next()%h;
    const dx = i%3 ? (next()%9)-4 : 0, dy=i%3===1 ? 0 : (next()%5)-2;
    const xx=Math.min(w-1,Math.max(0,x+dx)), yy=Math.min(h-1,Math.max(0,y+dy));
    a.touch(x,y); a.touch(xx,yy);
    b.touchMove(x,y,xx,yy);
    if (i%17===0) { a.advance();b.advance(); }
    for (const name of ['x0','y0','x1','y1']) {
      assert.deepEqual(b.next[name],a.next[name]);
      assert.deepEqual(b.curr[name],a.curr[name]);
    }
    assert.equal(b.next.count,a.next.count);
    assert.equal(b.chunks.activeChunks,a.chunks.activeChunks);
    assert.deepEqual(b.chunks.dirty,a.chunks.dirty);
    assert.deepEqual(b.chunks.awakeTimer,a.chunks.awakeTimer);
  }
});
