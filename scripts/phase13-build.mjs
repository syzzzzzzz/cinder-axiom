// Native Cargo only; npm run build also works on TS-only machines. Never package stale target files.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const target='wasm32-unknown-unknown', out='crates/thermal/target';
const required=process.argv.includes('--wasm-only');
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
    modules['wasm-'+variant]=bytes.toString('base64');
  }
} else if(required){
  throw Error('Requires cargo and rustc with rustup target add '+target);
} else console.log('No local wasm32 Rust toolchain: producing a TS-only build.');
if(!required){
  const {build}=await import('vite');
  await build({define:{__THERMAL_MODULES__:JSON.stringify(modules)}});
}
