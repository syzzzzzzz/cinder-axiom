/** Test-only observation of the actual IndexedDB key/Blob and a narrowly scoped injected transport error.
 * Does not generate a save, modify its bytes, or replace the PHS3 decoder.
 * New inline reads are deliberately aborted only in negative controls; legacy Blob reads can be refused. */
export async function watchStorage(page,{seed, fault, observe}) {
  if(!seed&&!fault&&!observe)return;
  page.on('console',m=>{if(m.text().startsWith('U6_STORAGE '))console.log(m.text());});
  await page.addInitScript(({seed,fault,observe})=>{
    const emit=(kind,data={})=>{if(observe||fault)console.info('U6_STORAGE '+JSON.stringify({kind,...data}));};
    let assigned=false;
    if(seed){
      const random=Crypto.prototype.getRandomValues;
      Crypto.prototype.getRandomValues=function(a){
        if(!assigned&&a instanceof Uint16Array&&a.length===2){
          assigned=true;a.set(seed.split('-').map(x=>parseInt(x,36)));return a;
        }
        return random.call(this,a);
      };
    }
    const slots=new WeakSet(),aborted=new WeakSet(),observer=new WeakSet();
    window.__u6ObserverTx=observer;
    let injected=0;
    if(fault)window.__u6InjectedReads=0;
    const inject=()=>fault==='always'||fault==='once'&&!injected;
    const noteFault=(data)=>{injected++;window.__u6InjectedReads=injected;
      emit('injectedReadFault',{...data,attempt:injected,mode:fault});};
    for(const name of ['get','put','count','delete','clear']){
      const native=IDBObjectStore.prototype[name];
      IDBObjectStore.prototype[name]=function(...args){
        const req=native.apply(this,args);
        if(this.name==='checkpoints'){
          req.addEventListener('success',()=>{
            const value=req.result;
            const key=name==='put'?args[1]:args[0],tx=this.transaction;
            if(name==='get'&&value instanceof Blob&&!observer.has(tx))slots.add(value);
            if(name==='get'&&typeof key==='string'&&key.startsWith('current:chunk:')){
              if(!observer.has(tx)&&!aborted.has(tx)&&inject()){
                aborted.add(tx);noteFault({path:'inline-readonly-transaction',key,bytes:value?.byteLength});tx.abort();
              }
              if(key!=='current:chunk:0')return;
            }
            if(name==='put'&&typeof key==='string'&&key.startsWith('current:chunk:')&&key!=='current:chunk:0')return;
            if(name!=='get'||value!==undefined)emit(name,{key,
              value:value instanceof Blob?{bytes:value.size}:value instanceof ArrayBuffer?{bytes:value.byteLength}:value});
          });
          req.addEventListener('error',()=>emit(name+'Error',{name:req.error?.name,message:req.error?.message}));
        }
        return req;
      };
    }
    const original=Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer=function(){
      if(!slots.has(this))return original.call(this);
      const bytes=this.size;
      if(inject()){
        noteFault({path:'legacy-blob',bytes});
        return Promise.reject(new DOMException('U6 injected transport refusal','NotReadableError'));
      }
      return original.call(this).then(b=>{emit('realRead',{bytes,built:b.byteLength});return b;},error=>{
        emit('realReadError',{bytes,name:error.name,message:error.message});throw error;
      });
    };
  },{seed,fault,observe});
}
