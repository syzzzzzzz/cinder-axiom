import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const isolatedHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  define: {
    __FIELD_SOLVER__: JSON.stringify(process.env.MININOITA_FIELD_SOLVER ?? ''),
    __QA_RECORDER__: process.env.MININOITA_QA_RECORDER === '1',
  },
  // The PHS3 kernel graph uses constructor names as existing on-disk type tags.
  esbuild: { keepNames: true },
  server: { headers: isolatedHeaders },
  preview: { headers: isolatedHeaders },
  build: {
    rollupOptions: {
      input: {
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
        collapse: fileURLToPath(new URL('./collapse.html', import.meta.url)),
      },
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(file) {
          const id = file.replace(/\\/g, '/');
          if (id.includes('/src/audio/scores/') || id.endsWith('/MusicTheory.ts')) return 'ost-scores';
          if (id.endsWith('/MaterialAudioFrame.ts') || id.endsWith('/ThermalWitness.ts')) return 'simulation';
          if (id.includes('/src/audio/')) return 'audio-engine';
          if (id.includes('/src/render/')) return 'render-engine';
          if (/\/src\/(core|physics)\//.test(id)) return 'simulation';
          if (id.includes('/src/gameplay/')) return 'dungeon';
          return undefined;
        },
      },
    },
  },
});
