// Native Cargo only; npm run build also works on TS-only machines. Never package stale target files.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const target='wasm32-unknown-unknown', out='crates/thermal/target';
const only=process.argv.includes('--wasm-only');
const required=only||process.argv.includes('--strict');
const modules={};
const root=spawnSync('rustc',['--print','target-libdir','--target',target],{encoding:'utf8'});
if (root.status===0 && existsSync(root.stdout.trim()) && spawnSync('cargo',['--version']).status===0) {
  for(const variant of ['scalar','simd']){
    const flag=variant==='scalar'?'-simd128':'+simd128';
    const build=spawnSync('cargo',['build','--offline','--locked','--release','--target',target,
      '--target-dir',out,'--manifest-path','crates/thermal/Cargo.toml'],{
      env:{...process.env,RUSTFLAGS:'-C target-feature='+flag+' -C link-arg=-zstack-size=65536'},
      stdio:'inherit',
    });
    if(build.status!==0) throw build.error ?? Error('Failed to compile '+variant);
    const bytes=readFileSync(join(out,target,'release','thermal_flux.wasm'));
    const file=join(out,'thermal-'+variant+'.wasm');
    writeFileSync(file,bytes);
    console.log(createHash('sha256').update(bytes).digest('hex'),file);
    modules['wasm/thermal-'+variant+'.wasm']=bytes;
  }
} else if(required){
  throw Error('Requires cargo and rustc with rustup target add '+target);
} else console.log('No local wasm32 Rust toolchain: producing a TS-only build.');
if(!only){
  const {build}=await import('vite');
  const field = process.env.MININOITA_COMPILED_FIELD_FILE;
  if (field) modules['wasm/field-solver.wasm'] = readFileSync(field);
  const ready = Object.keys(modules).length === 3;
  if (required && !ready) throw Error('Release requires all three freshly compiled WASM modules');
  if (ready) for (const [name, bytes] of Object.entries(modules)) {
    if (!WebAssembly.validate(bytes)) throw Error('Invalid compiled WASM: ' + name);
    console.log('Production binary:', name, bytes.length, createHash('sha256').update(bytes).digest('hex'));
  }
  await build({
    define:{__RELEASE_WASM__:JSON.stringify(ready)},
    plugins: ready ? [{
      name:'cinder-wasm-binaries',
      generateBundle() {
        for (const [fileName, source] of Object.entries(modules)) {
          this.emitFile({type:'asset',fileName,source});
        }
      },
    }] : [],
  });
}
