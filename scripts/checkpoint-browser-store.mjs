// Read and verify the application's actual committed rows independently of its Continue menu.
// Supports the introduced inline record format and historical Blob slots; never manufactures PHS3 bytes.
export async function inspectCheckpoint(page, options={}) {
  return page.evaluate(async opts=>{
    const stored=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('cinder-axiom-dungeon',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('checkpoints');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('checkpoints','readonly'),table=tx.objectStore('checkpoints');
        window.__u6ObserverTx?.add(tx);
        let result,error;
        tx.oncomplete=()=>{db.close();error?reject(error):resolve(result);};
        tx.onabort=()=>{db.close();reject(error??tx.error??Error('Observer read aborted'));};
        const request=table.get('current');
        request.onsuccess=()=>{
          try{
            const row=request.result;
            if(row===undefined)return;
            if(row instanceof Blob){result={data:row,format:'legacy-blob',chunks:1,maxChunkBytes:row.size};return;}
            if(row?.format!=='phs3-inline-v1'||row.chunkBytes!==32768||!Number.isSafeInteger(row.bytes)||
              row.bytes<=0||row.bytes>256*1024*1024||row.chunks!==Math.ceil(row.bytes/32768))
              throw Error('Invalid committed manifest');
            const data=new Uint8Array(row.bytes);result={data,format:row.format,chunks:row.chunks,maxChunkBytes:0};
            for(let i=0;i<row.chunks;i++){
              const part=table.get(`current:chunk:${i}`);
              part.onsuccess=()=>{
                try{
                  const v=part.result,offset=i*32768;
                  if(!(v instanceof ArrayBuffer)||v.byteLength!==Math.min(32768,row.bytes-offset))
                    throw Error('Invalid committed chunk '+i);
                  result.maxChunkBytes=Math.max(result.maxChunkBytes,v.byteLength);
                  data.set(new Uint8Array(v),offset);
                }catch(cause){error=cause;tx.abort();}
              };
            }
          }catch(cause){error=cause;tx.abort();}
        };
      };
    });
    if(!stored)return null;
    const data=stored.data instanceof Blob? new Uint8Array(await stored.data.arrayBuffer()):stored.data;
    if(data.length<24)throw Error('Committed packet truncated');
    const tick=Number(new DataView(data.buffer,data.byteOffset,data.byteLength).getBigUint64(16,true));
    const result={format:stored.format,bytes:data.byteLength,chunks:stored.chunks,maxChunkBytes:stored.maxChunkBytes,tick};
    if(opts.expectedTick!==undefined&&tick!==opts.expectedTick)return result;
    if(opts.retainProbe)window.__cinderSaveProbe=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
    if(opts.digest!==false)result.sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))]
      .map(x=>x.toString(16).padStart(2,'0')).join('');
    if(opts.packet){
      let raw='';for(let i=0;i<data.length;i+=32768)raw+=String.fromCharCode(...data.subarray(i,i+32768));
      result.packet=btoa(raw);
    }
    return result;
  }, options);
}

// Only used by cold-process export/import controls. Legacy mode intentionally recreates the historical shape
// from the already committed real PHS3 packet, not from fixture state or fake checkpoint bytes.
export async function installCheckpoint(page,packet,legacy=false){
  await page.evaluate(({packet,legacy})=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('cinder-axiom-dungeon',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('checkpoints');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('checkpoints','readwrite'),rows=tx.objectStore('checkpoints');
      tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error??Error('Install aborted'));};
      const bytes=Uint8Array.from(atob(packet),c=>c.charCodeAt(0));rows.clear();
      if(legacy){rows.put(new Blob([bytes]),'current');return;}
      const chunks=Math.ceil(bytes.length/32768);
      for(let i=0;i<chunks;i++)rows.put(bytes.slice(i*32768,(i+1)*32768).buffer,`current:chunk:${i}`);
      rows.put({format:'phs3-inline-v1',bytes:bytes.length,chunks,chunkBytes:32768},'current');
    };
  }),{packet,legacy});
}
