import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const fromRoot = name => new URL('../' + name, import.meta.url);
const target = process.argv[2] ?? 'collapse-lab-offline.html';
const result = await build({
  root,
  configFile: false,
  build: {
    write: false,
    lib: {
      entry: fileURLToPath(fromRoot('src/ui/CollapseViewer.ts')),
      name: 'CinderCollapseLab',
      formats: ['iife'],
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const bundle = Array.isArray(result) ? result[0] : result;
const entry = bundle.output.find(item => item.type === 'chunk' && item.isEntry);
if (!entry || entry.imports.length || entry.dynamicImports.length || bundle.output.length !== 1) {
  throw Error('Expected one self-contained JS bundle');
}
const html = await readFile(fromRoot('collapse.html'), 'utf8');
const css = await readFile(fromRoot('src/ui/CollapseViewer.css'), 'utf8');
const style = '<link rel="stylesheet" href="./src/ui/CollapseViewer.css">';
const script = '<script type="module" src="./src/ui/CollapseViewer.ts"></script>';
if (!html.includes(style) || !html.includes(script)) throw Error('Collapse page entry tags changed');
await writeFile(target, html.replace(style, () => '<style>\n' + css + '\n</style>')
  .replace(script, () => '<script>\n' + entry.code.replace(/<\/script/gi, '<\\/script') + '\n</script>'), { flag: 'wx' });
console.log('Wrote standalone chamber:', target);
