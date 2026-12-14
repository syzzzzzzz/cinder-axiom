import { detectHardware, getCachedProfile, runCalibration, saveProfile, shouldSkipBenchmark,
  type CalibrationIssue, type HardwareProfile } from '../perf/BootBenchmark';
import { runStressTest, type StressReport } from '../perf/StressBenchmark';
import { isBootTier, persistManualQuality, readManualQuality, resolveManualQuality,
  unmeasuredQuality } from '../perf/BootPolicy';
import type { QualityTier } from '../perf/QualityProfiles';
import { BenchmarkOverlay } from '../ui/BenchmarkOverlay';
import type { GameSession } from './GameSession';
import type { PerformanceRuntime } from './PerformanceRuntime';
import type { SceneView } from './SceneView';
import * as ui from '../ui/HUD';

function settingsStorage() {
  try { return globalThis.localStorage; } catch { return undefined; }
}

/** Owns the menu flow; the calibration only ever receives a separate canvas and a local profile. */
export function createBootCalibration(session: GameSession, view: SceneView, performance: PerformanceRuntime,
  stopInput: () => void) {
  const gl = view.getRendererInfo() ? ui.canvas.getContext('webgl2') : null;
  const hardware = detectHardware(gl), storage = settingsStorage();
  let profile = view.lightingState().supported ? getCachedProfile(hardware) : null;
  let manual = resolveManualQuality(readManualQuality(storage),
    profile?.manualLocked ? profile.manualTier ?? profile.tier : null, performance.snapshot().mode);
  let pending: Promise<HardwareProfile | null> | null = null, abort: AbortController | null = null;
  let stressPending: Promise<StressReport | null> | null = null;
  let active = false;
  const overlay = new BenchmarkOverlay({
    rerun: () => { void run(true); },
    stress: () => { void runStress(); },
    skip, finished: finish,
    manual: tier => setManual(tier), automatic: () => setManual(null),
  });
  const headless = navigator.webdriver || /headlesschrome|jsdom|phantomjs/i.test(navigator.userAgent);
  const skipAuto = shouldSkipBenchmark(location.search, headless);
  function apply() {
    if (profile) {
      profile.manualLocked = manual !== null;
      if (manual) profile.manualTier = manual;
      else delete profile.manualTier;
    }
    const fallback = unmeasuredQuality(hardware.isMobile, hardware.isSoftwareRenderer, skipAuto);
    performance.setBootQuality(profile?.tier ?? fallback, manual);
    overlay.settings(profile, manual);
  }
  function setManual(tier: QualityTier | null) {
    if (tier !== null && !isBootTier(tier)) throw new RangeError('未知画质档位');
    manual = tier;
    persistManualQuality(storage, manual);
    apply();
    if (profile) saveProfile(profile);
  }
  performance.onLegacyQualityChange(mode => setManual(mode === 'highest' ? 'ULTRA' : mode === 'eco' ? 'LOW' : null));
  function finish() {
    if (!active) return;
    active = false;
    session.benchmarkActive = false;
    view.invalidateDisplay();
  }
  function skip() {
    abort?.abort();
    overlay.dismiss();
    overlay.notice('已跳过标定。现有画质设置不变。');
    finish();
  }
  function getHardwareProfile() { return profile ? { ...profile } : null; }
  function run(force = false): Promise<HardwareProfile | null> {
    if (pending) return pending;
    if (stressPending) return Promise.resolve(getHardwareProfile());
    if (gl && !view.lightingState().supported) {
      overlay.notice('当前光照路径不支持 RC，未生成硬件评分。');
      return Promise.resolve(null);
    }
    if (!force && (profile || skipAuto)) return Promise.resolve(getHardwareProfile());
    if (session.benchmarkActive) return Promise.resolve(null);
    if (!gl) { overlay.notice('WebGL2 当前不可用，保留现有画质。'); return Promise.resolve(null); }
    const controller = new AbortController();
    abort = controller;
    active = session.benchmarkActive = true;
    stopInput();
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', '全分辨率光热与物理标定视窗');
    overlay.begin(canvas, '地层观测仪 · 正在稳态标定光热与物理算力…');
    overlay.notice('');
    pending = Promise.resolve().then(async () => {
      try {
        const notices: Record<CalibrationIssue, string> = {
          unsupported: '此浏览器不支持 GPU 查询，无法评定硬件分数。现有画质不变。',
          insufficient: '有效 GPU 查询不足半数，未生成分数。可重新标定；现有画质不变。',
          incomplete: '标定未完成，现有画质不变。可重新标定。',
        };
        let notice = notices.incomplete;
        const measured = await runCalibration(canvas, hardware,
          (value, live) => overlay.progress(value, live), controller.signal,
          why => { notice = notices[why]; });
        if (controller.signal.aborted) return null;
        if (!measured || !view.lightingState().supported) {
          overlay.notice(notice);
          overlay.dismiss(); finish(); return null;
        }
        profile = measured;
        apply();
        saveProfile(profile);
        overlay.result(profile);
        return getHardwareProfile();
      } catch {
        if (!controller.signal.aborted) {
          overlay.notice('当前浏览器未能完成标定，画质未被覆盖。');
          overlay.dismiss(); finish();
        }
        return null;
      } finally {
        abort = null; pending = null;
      }
    });
    return pending;
  }
  function runStress(): Promise<StressReport | null> {
    if (stressPending) return stressPending;
    if (pending || session.benchmarkActive) return Promise.resolve(null);
    if (!gl || !view.lightingState().supported) {
      overlay.notice('当前环境不支持 RC，无法启动极端压力测试。');
      return Promise.resolve(null);
    }
    const controller = new AbortController();
    abort = controller;
    active = session.benchmarkActive = true;
    stopInput();
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', '极端光热与物理压力测试视窗');
    overlay.begin(canvas, '地层拷机舱 · 20 秒四阶梯丝滑光热压力测试');
    overlay.notice('');
    stressPending = Promise.resolve().then(async () => {
      try {
        const report = await runStressTest(canvas, hardware, live => overlay.stressProgress(live), controller.signal);
        if (controller.signal.aborted) return null;
        if (!report) {
          overlay.notice('压力测试未完成。');
          overlay.dismiss(); finish(); return null;
        }
        overlay.stressResult(report);
        return report;
      } catch {
        if (!controller.signal.aborted) {
          overlay.notice('压力测试异常中止。');
          overlay.dismiss(); finish();
        }
        return null;
      } finally {
        abort = null; stressPending = null;
      }
    });
    return stressPending;
  }
  apply();
  view.whenRendererReady(ready => {
    if (!ready || profile || !view.lightingState().supported) return;
    profile = getCachedProfile(hardware);
    manual = resolveManualQuality(readManualQuality(storage),
      profile?.manualLocked ? profile.manualTier ?? profile.tier : null, performance.snapshot().mode);
    apply();
  });
  return { run, runStress, getHardwareProfile };
}
export type BootCalibration = ReturnType<typeof createBootCalibration>;
