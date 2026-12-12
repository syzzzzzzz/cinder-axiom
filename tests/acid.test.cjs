const test=require('node:test'),a=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {AcidFragments,DETACHED}=require('../.test-build/core/Acid');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const idx=(x,y)=>y*M.W+x;
function isolatedStructuralPixels(s){
 const mat=s.world.mat,seen=new Uint8Array(M.SIZE),q=new Int32Array(M.SIZE);
 const isStructural=k=>k>=0&&k<M.SIZE&&(mat[k]===M.STONE||mat[k]===M.WOOD||mat[k]===M.METAL);
 let count=0;
 for(let i=0;i<M.SIZE;i++){
  if(!isStructural(i)||seen[i])continue;
  let head=0,tail=1;q[0]=i;seen[i]=1;
  const add=k=>{if(isStructural(k)&&!seen[k]){seen[k]=1;q[tail++]=k;}};
  while(head<tail){const k=q[head++];if(k%M.W)add(k-1);if(k%M.W<M.W-1)add(k+1);add(k-M.W);add(k+M.W);}
  if(tail<97)count+=tail;
 }
 return count;
}
test('acid preset settles corroded flecks instead of leaving them suspended',()=>{
 const s=new SimulationEngine();s.lab(4);
 let eroded=0,peakGas=0;
 for(let i=0;i<650;i++){
  s.step();eroded+=s.frameEvents.acidDissolveCount;
  if(i%25===0)peakGas=Math.max(peakGas,s.world.mat.reduce((n,m)=>n+(m===M.ACID_GAS),0));
 }
 a.ok(eroded>100&&peakGas>100);
 a.equal(isolatedStructuralPixels(s),0,'every surviving structural chip reached the basin');
});
test('detached multi-material chip falls, preserving colors and identity; unrelated metal wire stays fixed',()=>{
 const s=new SimulationEngine(),w=s.world;
 for(let x=10;x<140;x++)w.set(x,100,M.STONE);
 for(let x=30;x<33;x++)w.set(x,44,M.WOOD);
 w.set(31,43,M.METAL);
 w.set(87,60,M.METAL);w.set(88,60,M.METAL);
 const t=w.colorRGBA[idx(31,43)];
 new AcidFragments(w,s.dirty).afterDissolve(idx(31,45));
 a.ok(w.flags[idx(31,43)]&DETACHED);
 for(let i=0;i<140;i++)s.step();
 a.equal(w.mat[idx(87,60)],M.METAL);a.equal(w.mat[idx(88,60)],M.METAL);
 a.equal(w.mat.reduce((n,m)=>n+(m===M.WOOD),0),3);
 a.ok(w.mat.some((m,i)=>m===M.METAL&&i>=idx(0,97)&&w.colorRGBA[i]===t));
 for(let x=10;x<140;x++)a.equal(w.mat[idx(x,100)],M.STONE);
});
