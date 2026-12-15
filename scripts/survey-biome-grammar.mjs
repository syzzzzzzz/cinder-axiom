/** Serialized directly into Chromium. Rendering of color maps uses the game's actual fallback lighting. */
export async function captureBiome({biome,seed,strictSilhouette=false}) {
  const {LightField}=await import('/src/render/LightField.ts');
  const {LightFallback}=await import('/src/render/LightFallback.ts');
  const {binaryBiomeTiles,computeBiomeMorphometrics,validateDungeonMap}=await import('/src/gameplay/MapValidator.ts');
  const {phase,AIR,SPARK,SOLID,POWDER}=await import('/src/core/materials.ts');
  const {naturalBasinReadings}=await import('/src/gameplay/NaturalFluids.ts');
  const api=window.__GAME_API__;
  api.setLightingBackend('legacy');
  await api.startRoguelike(seed,{biomeId:biome});
  api.setPaused(true);
  const {dungeon,sim}=window.__MININOITA__, tower=dungeon.tower, w=sim.world;
  if(w.width!==1600 || w.height!==960 || tower.biomeId!==biome || !tower.grammar || !tower.validation?.valid)
    throw new Error('Unexpected production grammar tower: '+biome);
  const validation=validateDungeonMap(w,tower);
  if(!validation.valid) throw new Error(biome+' live floor invalid '+JSON.stringify(validation));
  const canvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
  const W=w.width,H=w.height,out=canvas(W,H),ctx=out.getContext('2d');
  const cw=200,ch=96,vw=480,vh=270;
  const base=canvas(vw,vh),light=canvas(vw,vh),actors=canvas(vw,vh);
  const bc=base.getContext('2d'),ec=actors.getContext('2d');
  const field=new LightField(w,sim.particles);
  field.resize(vw,vh);
  const fallback=new LightFallback(light.getContext('2d'),field);
  const pixels=new ImageData(new Uint8ClampedArray(field.albedo.buffer),vw,vh);
  const camera=dungeon.camera, originalX=camera.x,originalY=camera.y;
  for(let y=0;y<H;y+=ch) for(let x=0;x<W;x+=cw) {
    const ox=Math.max(0,Math.min(W-vw,x-140)),oy=Math.max(0,Math.min(H-vh,y-87)),sx=x-ox,sy=y-oy;
    camera.x=ox;camera.y=oy;
    field.refresh(ox,oy);field.localAmbient(tower.landmark);dungeon.light(field);
    bc.putImageData(pixels,0,0);
    ctx.drawImage(base,sx,sy,cw,ch,x,y,cw,ch);
    fallback.draw({mode:0,ambient:dungeon.ambient,rays:24,heat:false});
    ctx.drawImage(light,sx,sy,cw,ch,x,y,cw,ch);
    ec.clearRect(0,0,vw,vh);
    dungeon.draw(ec,false,sim.ticks,ox,oy);
    ctx.drawImage(actors,sx,sy,cw,ch,x,y,cw,ch);
  }
  camera.x=originalX;camera.y=originalY;
  const gray=canvas(W,H), gc=gray.getContext('2d'), bits=gc.createImageData(W,H);
  for(let i=0,j=0;i<w.mat.length;i++,j+=4) {
    const m=w.mat[i], hard=m!==AIR && m!==SPARK && (phase[m]===SOLID || phase[m]===POWDER);
    bits.data[j]=bits.data[j+1]=bits.data[j+2]=hard?(strictSilhouette?0:23):(strictSilhouette?255:235);
    bits.data[j+3]=255;
  }
  gc.putImageData(bits,0,0);
  const structural=Uint8Array.from(w.mat,m=>Number(m!==AIR && m!==SPARK && (phase[m]===SOLID || phase[m]===POWDER)));
  const digest=await crypto.subtle.digest('SHA-256',structural);
  const structuralSha256=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  return {
    structuralSha256,fixtureCount:tower.fixtures.length,
    canopyLamps:tower.fixtures.filter(f=>f.kind==='canopy').map(({x,y,biome})=>({x,y,biome})),
    seed,hardwareAccelerated:false,ticksAtCapture:sim.ticks,
    color:out.toDataURL('image/png').split(',')[1],mask:gray.toDataURL('image/png'),
    metrics:computeBiomeMorphometrics(binaryBiomeTiles(w)), validation,
    attempts:tower.attempts,landmark:tower.grammar.landmarkName,landmarkBounds:tower.landmark,
    routeNodes:tower.grammar.route?.length??0,deviceCount:tower.biomeDevices.length,
    sideChallenge:Boolean(tower.grammar.challengeRoom),reservoirs:naturalBasinReadings(w),
  };
}
export async function composeBlindSheets(tiles) {
  const W=960,H=576,gap=12,label=93,width=3*W+4*gap,height=2*H+3*gap,keyHeight=height+2*label;
  const canvas=(h)=>Object.assign(document.createElement('canvas'),{width,height:h});
  const image=canvas(height),key=canvas(keyHeight),ic=image.getContext('2d'),kc=key.getContext('2d');
  ic.fillStyle=kc.fillStyle='#808080';
  ic.fillRect(0,0,width,height);kc.fillRect(0,0,width,keyHeight);
  ic.imageSmoothingEnabled=kc.imageSmoothingEnabled=false;
  for(let i=0;i<tiles.length;i++) {
    const q=tiles[i], map=new Image();map.src=q.mask;await map.decode();
    const row=(i/3)|0,x=gap+(i%3)*(W+gap),y=gap+row*(H+gap),ky=y+row*label;
    ic.drawImage(map,x,y,W,H);kc.drawImage(map,x,ky,W,H);
    kc.fillStyle='#171717';kc.fillRect(x,ky+H,W,label);
    kc.fillStyle='#fff';kc.font='bold 28px sans-serif';
    kc.fillText((i+1)+'. '+q.name,x+20,ky+H+33);
    const m=q.metrics, pct=n=>(n*100).toFixed(1)+'%';
    const first='H/V '+m.horizVertRatio.toFixed(2)+'    Max void '+m.maxCavityTiles+
      '    Mirror '+pct(m.bilateralSymmetry)+'    Sealed '+m.sealedVentChambers;
    const second='Orthogonal '+pct(m.orthogonalRatio)+'    45° '+pct(m.diagonal45Ratio)+
      '    Organic '+pct(m.organicSmoothRatio);
    kc.font='18px sans-serif';
    kc.fillText(first,x+20,ky+H+57);kc.fillText(second,x+20,ky+H+81);
  }
  return {image:image.toDataURL('image/png').split(',')[1],key:key.toDataURL('image/png').split(',')[1],
    width,height,keyHeight};
}

/** Assemble two full-resolution 3-column, 2-row plates. Never resample the 1600×960 map pixels. */
export async function composePhase9dSheet({tiles, grayscale, version}) {
  const W=1600,H=960,G=20,header=94,foot=86;
  const width=3*W+4*G,height=header+2*(H+foot)+3*G;
  const sheet=Object.assign(document.createElement('canvas'),{width,height});
  const c=sheet.getContext('2d');
  const mono=grayscale;
  c.fillStyle=mono?'#fff':'#171723';
  c.fillRect(0,0,width,height);
  c.fillStyle=mono?'#000':'#f6ebd4';
  c.font='bold 48px sans-serif';
  c.fillText('MiniNoita v'+version+(mono?'  /  Geometry & pacing':'  /  Six biome panoramas'),G*2,56);
  c.font='25px sans-serif';
  c.fillText('Fixed seed: GRAMMAR-BLIND-9     ·     Each tile: 1600 × 960',G*2,89);
  const pct=n=>(n*100).toFixed(1)+'%';
  for(let i=0;i<tiles.length;i++){
    const q=tiles[i], p=q.validation.pacing, map=new Image();
    if(!p)throw Error('Missing measured map validator pacing');
    map.src=mono?q.mask:'data:image/png;base64,'+q.color;
    await map.decode();
    const x=G+(i%3)*(W+G), y=header+G+Math.floor(i/3)*(H+foot+G);
    c.drawImage(map,x,y);
    const line=y+H;
    c.fillStyle=mono?'#000':'#242132';
    c.fillRect(x,line,W,foot);
    c.fillStyle='#fff';
    c.font='bold 31px sans-serif';
    c.fillText(q.name,x+22,line+34);
    c.font='22px sans-serif';
    c.fillText('Entry → Combat → Landmark / exit',x+22,line+68);
    c.fillText('Solid '+pct(p.global)+'     ·     Sealed '+p.sealedCount,x+700,line+33);
    c.fillText('Landmark '+pct(p.landmarkArea)+' area / '+pct(p.landmarkSolidity)+' solid',x+700,line+68);
    const values=[p.entrance,p.middle,p.climax];
    c.font='19px sans-serif';
    for(let k=0;k<values.length;k++) {
      const value=values[k], xx=x+1190+k*130;
      c.fillText(pct(value),xx,line+34);
      c.fillStyle=mono?'#888':'#6e627a';
      c.fillRect(xx,line+46,100,10);
      c.fillStyle=mono?'#fff':'#f2b664';
      c.fillRect(xx,line+46,Math.round(100*value),10);
      c.fillStyle='#fff';
    }
  }
  return {width,height,data:sheet.toDataURL('image/png').split(',')[1]};
}
