const {test}=require('node:test'),assert=require('node:assert/strict');
const {LightField}=require('../.test-build/render/LightField');
const {Player}=require('../.test-build/gameplay/Player');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {CanvasRenderer}=require('../.test-build/render/CanvasRenderer');
const {W,H,STONE}=require('../.test-build/core/materials');
test('a camera-relative player lamp moves, casts within 91px, and leaves no source after death',()=>{
 const sim=new SimulationEngine();sim.resize(800,480);
 const field=new LightField(sim.world,sim.particles),p=new Player();p.reset(292,136);field.refresh(100,42);p.lantern(field);
 assert.equal(field.pointCount,1);assert.deepEqual([...field.pointPositions.slice(0,3)],[195.5,100.5,91]);
 assert.deepEqual([...field.meta.slice((100*W+195)*4,(100*W+195)*4+3)],[255,165,65]);
 p.x+=18;field.refresh(100,42);p.lantern(field);
 assert.equal(field.pointPositions[0],213.5);assert.equal(field.meta[(100*W+195)*4],0);
 p.hp=0;field.refresh(100,42);p.lantern(field);assert.equal(field.pointCount,0);
});
test('air windows retain emission without occluding and software mode retains distinct foreground brick pigments',()=>{
 const sim=new SimulationEngine(),w=sim.world,f=new LightField(w,sim.particles);
 const window=4*W+7;w.bgColorRGBA[window]=0xff46341f;w.lightMetaRGBA[window]=0x001a1108;
 f.refresh();assert.deepEqual([...f.meta.slice(window*4,window*4+4)],[8,17,26,0]);
 w.set(8,4,STONE);w.set(9,4,STONE);w.colorRGBA[window+1]=0xff96815c;w.colorRGBA[window+2]=0xff434039;
 let raster;const c={createImageData:(width,height)=>({data:new Uint8ClampedArray(width*height*4)}),fillRect(){},putImageData(img){raster=new Uint32Array(img.data.buffer);}};
 const r=new CanvasRenderer(c,w.mat,w.flags);r.setWorld(w);r.draw();
 assert.deepEqual([raster[window],raster[window+1],raster[window+2]],[0xff46341f,0xff96815c,0xff434039]);
});
