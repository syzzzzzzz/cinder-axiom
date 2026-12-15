import type { QualityProfile } from '../perf/QualityProfiles';
import { reflectionSteps } from './LiquidReflections';
import fullscreen from './shaders/fullscreen.vert?raw';
import lighting from './shaders/lighting.frag?raw';
import denoise from './shaders/denoise.frag?raw';
import bloom from './shaders/bloom.frag?raw';
import composite from './shaders/composite.frag?raw';

import { GLPasses } from './GLPasses';

export const displayShaderSources = [lighting, denoise, bloom, composite] as const;
export { fullscreen as fullscreenSource };
export abstract class RenderPrograms extends GLPasses {
  protected contextFor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      depth: false,
      stencil: false,
      antialias: false,
      powerPreference: 'high-performance',
      // The caller may stop drawing when the scene is paused; retain its last frame.
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error('浏览器未提供 WebGL2，可使用兼容光照或启用浏览器硬件加速。');
    return gl;
  }
  reflectionsEnabled = true;
  protected adaptiveTier: 0 | 1 | 2 = 0;
  protected profile:Readonly<QualityProfile>|null=null;
  abstract invalidate():void;
  setQualityProfile(profile:Readonly<QualityProfile>|null) {
    if(this.profile===profile)return false;
    this.profile=profile;
    this.invalidate();
    return true;
  }
  setAdaptiveTier(tier: 0 | 1 | 2) {
    if (this.adaptiveTier !== tier) { this.adaptiveTier = tier; this.invalidate(); }
  }
  get reflectionSteps() {
    return this.profile?(this.reflectionsEnabled?this.profile.ssrSteps:0):
      reflectionSteps(this.adaptiveTier,this.reflectionsEnabled);
  }
  protected createPrograms() {
    const g = this.gl;
    const vertex = this.shader(g.VERTEX_SHADER, fullscreen, 'fullscreen');
    try {
      return {
        lighting: this.program(
          vertex,
          lighting,
          'lighting',
          ['u_lightMetaTex'],
          [
            'u_frameIndex',
            'u_rayCount',
            'u_ambient', 'u_ambientZone', 'u_ambientScale',
            'u_lightBounds',
            'u_useLightBounds',
            'u_pointCount',
            'u_pointPos[0]',
            'u_pointColor[0]',
          ],
        ),
        denoise: this.program(
          vertex,
          denoise,
          'denoise',
          ['u_currentTex', 'u_historyTex', 'u_lightMetaTex'],
          ['u_historyValid'],
        ),
        bloom: this.program(vertex, bloom, 'bloom', ['u_srcTex'], ['u_mode', 'u_offset', 'u_postTier']),
        composite: this.program(
          vertex,
          composite,
          'composite',
          ['u_albedoTex', 'u_lightMetaTex', 'u_lightTex', 'u_bloomTex', 'u_scienceTex', 'u_rcTex',
            'u_rcBloomTex', 'u_caustics', 'u_sdfTex'],
          ['u_skipBloom','u_ssrSteps', 'u_debugMode', 'u_heatEnabled', 'u_time', 'u_backend', 'u_split',
            'u_hasCaustics', 'u_sdfAvailable', 'u_postTier', 'u_gradeBiome', 'u_shock'],
        ),
      };
    } finally {
      g.deleteShader(vertex);
    }
  }
}
