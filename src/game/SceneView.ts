import { cameraFocus } from '../ui/DialogueDirector';
import { WorldLettering } from '../ui/WorldLettering';
import '../ui/world-lettering.css';
import { presentationZoom, screenShake } from '../ui/MotionPreference';
import { PresentationOptics } from './PresentationOptics';
import { bindTerrainDisplay } from './TerrainDisplay';
import { ElectromagneticOverlay } from '../ui/ElectromagneticOverlay';
import { bindThermal } from './BrowserThermal';
import type { QualityProfile } from '../perf/QualityProfiles';
import type { AdaptiveTier } from './AdaptiveGovernor';
import type { GameSession } from './GameSession';
import type { GameHud } from './GameHud';
import { W, H } from '../core/materials';
import { StructureEffects } from '../render/StructureEffects';
import { ParticleRenderer } from '../render/ParticleRenderer';
import { CanvasRenderer } from '../render/CanvasRenderer';
import { WebGLRenderer } from '../render/WebGLRenderer';
import { LightField, lightOptions } from '../render/LightField';
import { LightFallback } from '../render/LightFallback';
import { ScienceDisplay } from '../render/ScienceDisplay';
import { lightingControls } from '../render/LightingControls';
import { LightBudget, shouldDowngradeMotionLight } from '../render/LightBudget';
import { LightDiscoveries } from '../render/LightDiscoveries';
import { showArenaLighting } from '../ui/Presets';
import { opticalBenchBeam } from '../ui/OpticalBench';
import { createOpticalSink } from '../render/OpticalDose';
import * as ui from '../ui/HUD';
import { WindTunnelPanel } from '../ui/WindTunnelPanel';
import type { ProbePin } from '../ui/VirtualProbes';
import { LabProbes } from '../lab/LabProbes';
import { ProbeTelemetryPanel } from '../ui/ProbeTelemetryPanel';
/** Owns GPU/Canvas resources for the current logical viewport. Positions and sizes are in world pixels. */
export function createSceneView(session: GameSession) {
  const ids = ['compatLight', 'scienceCanvas', 'particles', 'structuralFX', 'actors', 'overlay'];
  const probes = new LabProbes(), film = new PresentationOptics();
  const readPins:ProbePin[]=[];
  type AcceptLight = Parameters<WebGLRenderer['sampleProbeLight']>[4];
  const acceptLight: AcceptLight = (id,generation,tick,lux,availableTick,frame,green,r,g,b,isRC) => {
    if (discoveries.accept(id,generation,lux,green)) return;
    if (isRC) probes.acceptLight(id,generation,tick,lux,availableTick,frame,r,g,b);
    else probes.acceptLegacyLight(id,generation,tick,lux,availableTick,frame);
  };
  const field = new LightField(session.sim.world, session.sim.particles);
  field.refresh();
  let renderer: WebGLRenderer | null = null,
    fallback: CanvasRenderer | null = null,
    fallbackLight: LightFallback | null = null;
  try {
    renderer = new WebGLRenderer(ui.canvas, field, ui.notice, true);
  } catch (e) {
    const context = ui.replaceCanvas().getContext('2d');
    if (context) {
      fallback = new CanvasRenderer(context, session.sim.world.mat, session.sim.world.flags);
      fallback.setWorld(session.sim.world);
      const compat = ui.get<HTMLCanvasElement>('compatLight').getContext('2d');
      if (compat) fallbackLight = new LightFallback(compat, field);
      ui.state.title = 'WebGL2 不可用，使用 Canvas 2D 兼容光影';
    } else {
      ui.notice.textContent = String(e);
      ui.notice.hidden = false;
    }
  }
  const lightMode = ui.get<HTMLSelectElement>('lightMode'),
    ambient = ui.get<HTMLInputElement>('ambient'),
    rays = ui.get<HTMLSelectElement>('rays'),
    heat = ui.get<HTMLInputElement>('heat');
  const science = new ScienceDisplay(
    lightMode,
    ui.get<HTMLCanvasElement>('scienceCanvas'),
    ui.canvas,
    ui.get('scienceLegend'),
    renderer,
  );
  const lightBudget = new LightBudget();
  const discoveries = new LightDiscoveries();
  let syncLab = () => {};
  let lightInvalid = true,
    settleEnd = 0,
    lastFallback = -100,
    lastReflectionPaint = -100,
    hadParticles = false,
    fieldDirty = true,
    geometryDirty = true,
    usingMotionLight = false;
  let qualityTier: QualityProfile['tier'] | null = null;
  function lightingUI() {
    const mode = Number(lightMode.value);
    science.selectMode(mode);
    lightOptions.mode = renderer || mode < 3 ? mode : mode === 3 ? 2 : 0;
    lightOptions.ambient = ambient.valueAsNumber / 100;
    lightOptions.rays = Number(rays.value);
    lightOptions.heat = heat.checked && !heat.disabled;
    ui.get('ambientValue').textContent = ambient.value + '%';
    lightInvalid = true;
    settleEnd = 0;
  }
  const ls = ui.get('lightStatus');
  ls.textContent = renderer ? 'WebGL2 · 准备光影' : fallbackLight ? '兼容光影' : '不支持光影';
  renderer?.deferred?.onReady(ready => {
    if (ready) { ls.textContent = 'WebGL2 · ' + renderer!.format; displayDirty = fieldDirty = true; }
  });
  if (!renderer) {
    heat.disabled = true;
    heat.checked = false;
    heat.parentElement!.title = '热浪仅在 WebGL2 模式可用。';
  }
  lightMode.onchange = ambient.oninput = rays.onchange = heat.onchange = lightingUI;
  lightingUI();
  const structureEffects=new StructureEffects(ui.get<HTMLCanvasElement>('structuralFX').getContext('2d')!);
  const actorCtx = ui.get<HTMLCanvasElement>('actors').getContext('2d')!;
  const ctx = ui.overlay.getContext('2d')!, lettering = new WorldLettering(actorCtx, session.viewport);
  const effects = new ParticleRenderer(
    ui.get<HTMLCanvasElement>('particles').getContext('2d')!,
    session.sim.particles,
    session.sim.explosions,
  );
  session.metrics.renderer = renderer ? 'WebGL2' : fallback ? 'Canvas 2D' : '不可用';
  ui.canvas.dataset.renderer = session.metrics.renderer;
  ui.canvas.setAttribute('aria-label', '炼金谜题画布：放置限量材料');
  ui.get('engine').textContent = session.metrics.renderer + ' / 固定 60 Hz';
  const probePanel = new ProbeTelemetryPanel(probes, session, ui.canvas);
  const windBench = new WindTunnelPanel(session, ui.canvas);
  const emOverlay = new ElectromagneticOverlay(session);
  const lighting = lightingControls(renderer, () => { displayDirty = true; });
  const bounce = ui.get<HTMLInputElement>('multiBounceGI');
  bounce.disabled = !renderer?.rcAvailable;
  function setMultiBounceGI(enabled: boolean) {
    if (typeof enabled !== 'boolean') throw new TypeError('彩色反弹光必须设为布尔值。');
    bounce.checked = enabled;
    if (renderer) {
      renderer.multiBounceGI = enabled;
      renderer.invalidate();
    }
    displayDirty = true;
    return Boolean(renderer?.rcAvailable && enabled);
  }
  bounce.onchange = () => setMultiBounceGI(bounce.checked);
  let overlayDrawn = false,
    displayDirty = true,
    lastCameraX = -1,
    lastCameraY = -1,
    boundWorld = session.sim.world,
    opticalEpoch = 0,
    lightUploadTick = -1;
  const terrainPresentation = bindTerrainDisplay(session, ui.get('terrainPatterns'), () => {
    fallback?.draw(session.viewport.x, session.viewport.y);
    lightInvalid = geometryDirty = fieldDirty = true;
  });
  function invalidateScene(retainProbes = false, preserveStructures = false) {
    terrainPresentation();
    emOverlay.reset();
    if (!session.isMenu() && bindThermal(session.sim.world)) fallback?.setWorld(session.sim.world);
    session.observeDiscoveries();
    // Every interactive sandbox uses the same support listener; menu art and puzzle
    // fixtures retain their own static boundary conditions. No body scan runs at bind.
    if (!preserveStructures) session.structures.bind(session.isDungeon() || session.mode === 'SANDBOX', true);
    field.setRigidSource(session.structures.bodies);
    discoveries.reset();
    if (retainProbes) probes.resetHistory(session.sim.ticks, session.sim.world);
    else probes.clear();
    opticalEpoch++; lightUploadTick = -1;
    session.scriptedCast = null;
    session.viewport.x = session.isDungeon() ? session.dungeon.camera.x : 0;
    session.viewport.y = session.isDungeon() ? session.dungeon.camera.y : 0;
    if (session.sim.world !== boundWorld) {
      boundWorld = session.sim.world,
    opticalEpoch = 0,
    lightUploadTick = -1;
      field.setSource(session.sim.world, session.sim.particles);
      fallback?.setWorld(session.sim.world);
      effects.setSource(session.sim.particles, session.sim.explosions);
    }
    lightBudget.reset();
    renderer?.invalidate();
    session.overlayDirty = lightInvalid = geometryDirty = fieldDirty = true;
    lastCameraX = lastCameraY = -1; actorCtx.clearRect(0, 0, session.viewport.width, session.viewport.height);
  }
  function resizeViewport(w: number, h: number) {
    ui.get('stage').style.setProperty('--viewport-ratio', w + ' / ' + h);
    if (session.viewport.width === w && session.viewport.height === h) return;
    session.viewport.width = w;
    session.viewport.height = h;
    ui.canvas.width = w;
    ui.canvas.height = h;
    for (const id of ids) {
      const c = ui.get<HTMLCanvasElement>(id);
      c.width = w;
      c.height = h;
    }
    field.resize(w, h);
    renderer?.resize(w, h);
    fallback?.resize(w, h);
    session.dungeon.camera.setViewport(w, h);
    session.menuCamera.setViewport(w, h);
  }
  let lastZoom = -1;
  function setZoom(value: number) {
    if (lastZoom === value) return;
    lastZoom = value;
    ui.get('stage').style.setProperty('--death-zoom', String(value));
  }
  function invalidateLighting() {
    fieldDirty = true;
  }
  function invalidateDisplay() {
    displayDirty = fieldDirty = true;
  }
  function invalidateGeometry() {
    discoveries.reset();
    lightInvalid = true;
    renderer?.invalidate();
  }
  function refreshLightSources(ox: number, oy: number) {
    field.setRigidSource(session.structures.bodies);
    field.refresh(ox, oy);
    field.localAmbient(session.isDungeon() ? session.dungeon.tower?.landmark : undefined);
    if (session.showcaseId) showArenaLighting(field, session.sim, session.showcaseId);
    if (session.isPuzzle()) session.puzzle.light(field);
    else if (session.isDungeon()) session.dungeon.light(field);
    else if (session.isWizard()) session.wizard.light(field);
  }
  function render(now: number, delta: number, tickBefore: number, hud: GameHud) {
    const juice = session.isDungeon() ? session.dungeon.juice : null;
    const origin=(axis:'x'|'y',size:number)=>cameraFocus(axis,session.dungeon.camera[axis],size,now);
    const ox = session.isDungeon()
      ? Math.max(0, Math.min(session.sim.world.width-session.viewport.width,
          Math.round(origin('x',session.viewport.width)+screenShake(juice?.shakeX))))
      : session.menuCamera.x;
    const oy = session.isDungeon()
      ? Math.max(0, Math.min(session.sim.world.height-session.viewport.height,
          Math.round(origin('y',session.viewport.height)+screenShake(juice?.shakeY))))
      : session.menuCamera.y;
    session.viewport.x = ox;
    session.viewport.y = oy;
    setZoom(presentationZoom(juice?.deathZoom));
    const movedCamera = ox !== lastCameraX || oy !== lastCameraY;
    if (movedCamera) {
      opticalEpoch++;
      lastCameraX = ox; lastCameraY = oy;
      renderer?.invalidate(); session.overlayDirty = fieldDirty = true;
    }
    const hasParticles = session.sim.particles.count > 0;
    const sceneChanged = session.sim.changed || movedCamera;
    const inspectUpdate = sceneChanged || displayDirty || lightInvalid || session.sim.ticks !== tickBefore;
    science.draw(session.sim, ox, oy, session.viewport.width, session.viewport.height, inspectUpdate);
    if (sceneChanged) {
      fallback?.draw(ox, oy);
      geometryDirty = fieldDirty = true;
      session.sim.changed = false;
    }
    if (
      (session.sim.ticks !== tickBefore || displayDirty) &&
      (hasParticles || hadParticles || session.isWizard() || session.isPuzzle() || session.showcaseId !== 0)
    )
      fieldDirty = true;
    hadParticles = hasParticles;
    const optical = session.showcaseId === 17;
    const motionLight = lightBudget.update(
      now,
      delta,
      !session.paused && !optical,
      shouldDowngradeMotionLight(qualityTier, session.isWizard() && (movedCamera || session.wizard.player.jetting)),
    );
    if (motionLight !== usingMotionLight) {
      usingMotionLight = motionLight;
      session.metrics.motionLighting = motionLight;
      lightInvalid = true;
    }
    if (renderer) {
      const w = session.sim.world; film.update(session, renderer);
      renderer.optics.beam = optical ? opticalBenchBeam(w.width, w.height, ox, oy) : null;
      renderer.optics.sink = optical && !session.paused
        ? createOpticalSink(session.sim, ox, oy, opticalEpoch)
        : null;
      if (fieldDirty) {
        refreshLightSources(ox, oy);
        renderer.upload(geometryDirty);
        lightUploadTick = session.sim.ticks;
        geometryDirty = fieldDirty = false;
        displayDirty = true;
        settleEnd = now + 340;
      }
      if (lightInvalid) {
        settleEnd = now + 340;
        displayDirty = true;
        lightInvalid = false;
      }
      if (
        displayDirty ||
        (science.mode >= 3 && inspectUpdate) ||
        (!session.paused && lightOptions.mode === 0 && renderer.reflectionSteps > 0 &&
          field.hasReflectors && now - lastReflectionPaint >= (qualityTier === 'ULTRA' ? 16 : 33)) ||
        (!motionLight &&
          (now <= settleEnd ||
            (!session.paused && lightOptions.heat && lightOptions.mode === 0 && field.hot)))
      ) {
        renderer.draw(now, lightOptions, motionLight);
        lastReflectionPaint=now;
        displayDirty = false;
      } else renderer.pollGpuFrame();
    } else if (
      fallbackLight &&
      (lightInvalid || fieldDirty || displayDirty) &&
      (movedCamera || now - lastFallback >= 27)
    ) {
      if (fieldDirty) {
        refreshLightSources(ox, oy);
      }
      fallbackLight.draw(lightOptions, motionLight);
      lastFallback = now;
      lightInvalid = fieldDirty = displayDirty = false;
    }
    if (renderer) {
      const pins = probes.fillPositions(readPins), mode = renderer.effectiveBackend;
      const w = session.sim.world;
      if ((mode === 'rc' || mode === 'split') && lightOptions.mode === 0 && !session.isMenu()) {
        const witness = discoveries.probe(now,w,field,session.viewport,lightOptions.ambient,
          renderer.multiBounceGI, session.showcaseId === 17);
        if (witness && (mode === 'rc' || witness.x - ox >= renderer.split * field.width)) {
          pins.push(witness);
          displayDirty = true; // Another settled RC frame can confirm a late witness while paused.
        }
      }
      renderer.sampleCarbon(session.sim, opticalEpoch, !session.paused && !session.isMenu());
      renderer.sampleProbeLight(pins,session.sim.ticks,ox,oy,acceptLight,lightUploadTick);
    }
    probePanel.render(session.mode === 'SANDBOX', session.viewport);
    windBench.render(now);
    emOverlay.render(now);
    lighting.sync();
    syncLab();
    bounce.disabled = !renderer?.rcAvailable || lighting.lightingState().requested === 'legacy';
    const brushHover =
      !session.isMenu() &&
      session.brush.hover &&
      (!session.isWizard() || session.wizard.paint || (session.isDungeon() && hud.hub.drawerOpen));
    if (
      session.overlayDirty &&
      ((session.debugBar && ui.debug.checked) || brushHover || overlayDrawn)
    ) {
      ctx.clearRect(0, 0, session.viewport.width, session.viewport.height);
      overlayDrawn = (session.debugBar && ui.debug.checked) || brushHover;
      if (session.debugBar && ui.debug.checked) {
        const r = session.sim.dirty.curr;
        ctx.strokeStyle = '#55ecd0b5';
        ctx.lineWidth = 0.7;
        for (let i = 0; i < r.x1.length; i++)
          if (
            r.x1[i] >= 0 &&
            r.x1[i] >= ox &&
            r.x0[i] < ox + session.viewport.width &&
            r.y1[i] >= oy &&
            r.y0[i] < oy + session.viewport.height
          )
            ctx.strokeRect(
              r.x0[i] - ox + 0.35,
              r.y0[i] - oy + 0.35,
              r.x1[i] - r.x0[i] + 0.3,
              r.y1[i] - r.y0[i] + 0.3,
            );
      }
      if (brushHover) {
        ctx.beginPath();
        ctx.strokeStyle = '#fffad0';
        ctx.lineWidth = 0.8;
        ctx.arc(
          session.brush.x - ox + 0.5,
          session.brush.y - oy + 0.5,
          session.isPuzzle()
            ? Math.max(1, hud.puzzleHUD.brushRadius)
            : session.isDungeon() && hud.hub.drawerOpen
              ? Math.max(1, hud.hub.radius)
              : ui.radius.valueAsNumber,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
    }
    session.overlayDirty = false;
    effects.draw(ox, oy);
    structureEffects.draw(session.structures,ox,oy,session.sim.ticks,!renderer);
    if (session.isPuzzle()) {
      actorCtx.clearRect(0, 0, W, H);
      session.puzzle.draw(actorCtx);
      hud.puzzleHUD.update(session.demo.active);
    }
    if (session.isWizard()) {
      if (session.isDungeon()) {
        session.dungeon.draw(
          actorCtx,
          session.brush.hover && !hud.hub.drawerOpen,
          session.sim.ticks,
          ox,
          oy,
        );
        if (session.dungeon.run.state !== 'dead') hud.dungeonHUD.update();
      } else session.wizard.draw(actorCtx, session.brush.hover, session.sim.ticks);
      hud.wizardHUD.update();
    }
    lettering.flush(lastZoom, session.isDungeon() ? session.dungeon.wizard.player : undefined);
  }
  return {
    ...lighting,
    windBench,
    probes,
    whenRendererReady: (f: (ready: boolean) => void) => renderer?.deferred ? renderer.deferred.onReady(f) : f(false),
    bindLabSync: (sync: () => void) => { syncLab = sync; },
    clearProbes: () => probes.clear(),
    sampleProbes: () => { if (session.mode === 'SANDBOX') probes.sample(session.sim, session.structures.bodies); },
    captureProbe: (x: number, y: number) =>
      probePanel.capturePlacement(session.mode === 'SANDBOX', x, y, session.sim),
    setMultiBounceGI,
    getMultiBounceGI: () => Boolean(renderer?.rcAvailable && renderer.multiBounceGI),
    getOpticalMetrics: () => renderer?.getOpticalMetrics() ?? null,
    setQualityProfile: (profile:Readonly<QualityProfile>|null) => {
      qualityTier = profile?.tier ?? null;
      if(renderer?.setQualityProfile(profile)) lightInvalid=true;
    },
    setAdaptiveTier: (tier:AdaptiveTier) => renderer?.setAdaptiveTier(tier),
    setReflections: (enabled:boolean) => {
      if(typeof enabled!=='boolean')throw new TypeError('液面倒影须为布尔值。');
      if(renderer) renderer.reflectionsEnabled=enabled;
      displayDirty=true;
      return renderer?.reflectionSteps??0;
    },
    reflectionSteps: () => renderer?.reflectionSteps??0,
    getGpuMetrics: () => renderer?.getGpuMetrics() ?? null,
    getRendererInfo: () => renderer?.getRendererInfo() ?? null,
    ambient,
    cycleScienceView: () => science.cycleMode(),
    lightingUI,
    invalidateScene,
    resizeViewport,
    setZoom,
    invalidateLighting,
    invalidateDisplay,
    invalidateGeometry,
    render,
  };
}
export type SceneView = ReturnType<typeof createSceneView>;
