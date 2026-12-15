import type { LightingBackend, WebGLRenderer } from './WebGLRenderer';
import { get } from '../ui/HUD';

/** A native range and an on-stage drag grip operate the same normalized boundary. */
export function lightingControls(renderer: WebGLRenderer | null, redraw: () => void) {
  const backend = get<HTMLSelectElement>('lightingBackend'), cascade = get<HTMLSelectElement>('rcCascade');
  const jfa = get<HTMLInputElement>('jfaAcceleration');
  const range = get<HTMLInputElement>('rcDivider'), handle = get<HTMLButtonElement>('rcGrip');
  const stage = get('stage'), status = get('rcState'), canvas = get<HTMLCanvasElement>('world');
  let requested: LightingBackend = 'auto', priorRequested = '', priorEffective = '',
    priorShown = false, priorSupported = false, priorSplit = '';
  const effectiveBackend = () => renderer?.effectiveBackend ??
    (canvas.dataset.renderer === '不可用' ? 'unavailable' : 'canvas');
  const label: Record<string,string> = { rc: '辐射级联', legacy: '传统随机射线', split: '左：传统 · 右：级联',
    canvas: 'Canvas 兼容', unavailable: '不可用', lost: '上下文中断', preparing: '正在准备光影' };
  function lightingState() {
    return { requested, effective: effectiveBackend(), rcBlockReason: renderer?.rcBlockReason ?? null,
      rcWork: renderer?.rcWork ?? null,
      jfaSupported: Boolean(renderer?.jfaAvailable), jfaAcceleration: Boolean(renderer?.jfaAvailable && jfa.checked),
      supported: Boolean(renderer?.rcAvailable), split: Number(range.value) / 100, cascade: Number(cascade.value) };
  }
  // Map shader UVs through the canvas object-fit and CSS zoom, not the stage width.
  // Re-measure only after a layout change; pointer handling reuses that same mapping.
  let geometryDirty = true, objectLeft = 0, objectWidth = 0;
  const invalidateLayout = () => { geometryDirty = true; };
  const sizeObserver = new ResizeObserver(invalidateLayout);
  sizeObserver.observe(stage); sizeObserver.observe(canvas);
  const observer = new MutationObserver(invalidateLayout);
  observer.observe(stage, {attributes:true, attributeFilter:['style','class']});
  observer.observe(canvas, {attributes:true, attributeFilter:['style','width','height','class']});
  observer.observe(document.body, {attributes:true, attributeFilter:['class','data-mode']});
  window.addEventListener('resize', invalidateLayout);
  function alignGrip() {
    const stageBox = stage.getBoundingClientRect(), box = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    let w = box.width, h = box.height;
    const fit = style.objectFit;
    if (fit === 'contain' || fit === 'cover') {
      const scale = (fit === 'cover' ? Math.max : Math.min)(w / canvas.width, h / canvas.height);
      w = canvas.width * scale; h = canvas.height * scale;
    }
    const position = style.objectPosition.split(' ');
    const offset = (raw: string, spare: number) =>
      raw?.endsWith('%') ? spare * parseFloat(raw) / 100 : parseFloat(raw) || 0;
    objectLeft = box.left + offset(position[0], box.width - w);
    objectWidth = w;
    const top = box.top + offset(position[1], box.height - h);
    const y = Math.max(stageBox.top, box.top, top), bottom = Math.min(stageBox.bottom, box.bottom, top+h);
    const x = objectLeft + w * Number(range.value) / 100;
    handle.style.left = (x - stageBox.left - stage.clientLeft) + 'px';
    handle.style.top = (y - stageBox.top - stage.clientTop) + 'px';
    handle.style.height = Math.max(0, bottom - y) + 'px';
    // A covered/zoomed texture can put the actual divider entirely outside the visible crop.
    handle.style.visibility = x < Math.max(stageBox.left,box.left) || x > Math.min(stageBox.right,box.right)
      ? 'hidden' : '';
    geometryDirty = false;
  }
  function sync() {
    const effective = effectiveBackend(), supported = Boolean(renderer?.rcAvailable);
    const field = canvas.dataset.scienceView;
    const shown = effective === 'split' && !['thermal', 'albedo', 'atmosphere', 'sdf'].includes(field ?? '');
    if (shown && (geometryDirty || !priorShown || priorSplit !== range.value)) alignGrip();
    if (priorEffective === effective && priorRequested === requested && priorSupported === supported &&
        priorShown === shown && priorSplit === range.value) return;
    priorEffective = effective; priorRequested = requested; priorSupported = supported;
    priorShown = shown; priorSplit = range.value;
    canvas.dataset.lightingBackend = effective;
    for (const opt of backend.options) opt.disabled = !supported && (opt.value === 'rc' || opt.value === 'split');
    backend.disabled = !renderer || effective === 'lost' || effective === 'preparing';
    cascade.disabled = !supported || requested === 'legacy';
    range.disabled = !shown;
    jfa.disabled = !renderer?.jfaAvailable || requested === 'legacy';
    handle.hidden = !shown;
    handle.setAttribute('aria-valuenow', range.value);
    const detail = renderer?.rcBlockReason;
    const unavailable = !supported && renderer && effective !== 'lost' && effective !== 'preparing';
    const reason = unavailable ? ' · RC 不可用' + (detail ? '：' + detail : '') : '';
    status.textContent = (label[effective] ?? effective) + reason;
  }
  function setLightingBackend(value: LightingBackend) {
    if (!['auto','rc','legacy','split'].includes(value)) throw new RangeError('Unknown lighting backend');
    requested = value;
    backend.value = value;
    if (renderer) { renderer.backend = value; renderer.invalidate(); }
    redraw(); sync();
    return lightingState();
  }
  function setLightingCascade(value: number) {
    if (!Number.isInteger(value) || value < -1 || value > 4) throw new RangeError('Cascade must be -1..4');
    cascade.value = String(value);
    if (renderer) { renderer.cascade = value; renderer.invalidate(); }
    redraw();
    return lightingState();
  }
  function setLightingSplit(fraction: number) {
    if (!Number.isFinite(fraction)) throw new RangeError('Invalid split');
    range.value = String(Math.round(Math.max(0, Math.min(1, fraction)) * 100));
    if (renderer) renderer.split = Number(range.value) / 100;
    redraw(); sync();
    return lightingState();
  }
  const setJfaAcceleration = (enabled: boolean) => {
    if (typeof enabled !== 'boolean') throw new TypeError('JFA 加速必须设为布尔值。');
    jfa.checked = enabled;
    if (renderer) { renderer.jfaAcceleration = enabled; renderer.invalidate(); }
    redraw();
    return lightingState();
  };
  jfa.onchange = () => setJfaAcceleration(jfa.checked);
  backend.onchange = () => setLightingBackend(backend.value as LightingBackend);
  cascade.onchange = () => setLightingCascade(Number(cascade.value));
  range.oninput = () => setLightingSplit(Number(range.value) / 100);
  const drag = (e: PointerEvent) => {
    if (geometryDirty) alignGrip();
    if (objectWidth > 0) setLightingSplit((e.clientX - objectLeft) / objectWidth);
  };
  handle.onpointerdown = e => { handle.setPointerCapture(e.pointerId); drag(e); };
  handle.onpointermove = e => { if (handle.hasPointerCapture(e.pointerId)) drag(e); };
  handle.onkeydown = e => {
    const dx = e.shiftKey ? 10 : 1;
    const next: Record<string,number> = {ArrowLeft:-dx,ArrowDown:-dx,ArrowRight:dx,ArrowUp:dx,Home:-100,End:100};
    if (!(e.key in next)) return;
    e.preventDefault(); e.stopPropagation();
    setLightingSplit((Number(range.value) + next[e.key]) / 100);
  };
  sync();
  return {sync, lightingState, setLightingBackend, setLightingSplit, setLightingCascade, setJfaAcceleration};
}
