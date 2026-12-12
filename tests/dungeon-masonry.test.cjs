const test=require('node:test'),a=require('node:assert/strict'),M=require('../.test-build/core/materials'),
 {GridWorld}=require('../.test-build/core/GridWorld'),{paintDungeonMasonry,masonryPixel}=require('../.test-build/gameplay/DungeonMasonry');
const red=n=>n&255;
test('brick bond shifts six pixels and keeps independent mortars, header bevel and soffit shading',()=>{
 const w=new GridWorld(100,48);for(let y=11;y<29;y++)for(let x=1;x<80;x++)w.set(x,y,M.STONE);
 const before=w.mat.slice();paintDungeonMasonry(w,'CRYSTAL_HALL');
 a.deepEqual(w.mat,before);a.ok(red(masonryPixel(12,2))<red(masonryPixel(15,2))*.81);
 a.ok(red(masonryPixel(18,8))<red(masonryPixel(15,8))*.81);
 for(const [y,d] of [[11,25],[12,11],[27,-12],[28,-26]])a.equal(red(w.colorRGBA[y*w.width+33])-red(masonryPixel(33,y)),d);
});
test('wood platform knees are background, rivets and grain are destructible planks',()=>{
 const w=new GridWorld(64,40);for(let y=8;y<12;y++)for(let x=5;x<52;x++)w.set(x,y,M.WOOD);
 const m=w.mat.slice();paintDungeonMasonry(w,'MINES');a.deepEqual(w.mat,m);
 a.equal(w.colorRGBA[9*64+7]&0xffffff,0xa19c92);
 const colors=new Set([8,9,10,11].flatMap(y=>[...w.colorRGBA.slice(y*64+5,y*64+52)]));a.ok(colors.size>=5);
 a.ok(w.bgColorRGBA[19*64+20]);a.equal(w.mat[19*64+20],M.AIR);w.set(7,9,M.AIR);a.equal(w.mat[9*64+7],M.AIR);
});
