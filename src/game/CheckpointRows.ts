// A single large ArrayBuffer also becomes an external Blob in Chromium's LevelDB-backed IDB.
// Keep each independent structured-clone value below the 64 KiB wrapper threshold (including overhead).
// https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/renderer/modules/indexeddb/docs/idb_data_path.md
export const CHUNK_BYTES = 32 * 1024;
export const MAX_CHECKPOINT_BYTES = 256 * 1024 * 1024; // Same bound as PHS3 SnapshotCodec.
export const CHECKPOINT_FORMAT = 'phs3-inline-v1';
export const chunkKey = (i:number) => `current:chunk:${i}`;
export type Manifest = { format:typeof CHECKPOINT_FORMAT; bytes:number; chunks:number; chunkBytes:number };
export function manifest(bytes:number): Manifest {
  if(!Number.isSafeInteger(bytes)||bytes<=0||bytes>MAX_CHECKPOINT_BYTES) throw new RangeError('Checkpoint byte limit');
  return {format:CHECKPOINT_FORMAT,bytes,chunks:Math.ceil(bytes/CHUNK_BYTES),chunkBytes:CHUNK_BYTES};
}
function verify(value:unknown):Manifest {
  if(!value||typeof value!=='object')throw new Error('Invalid save manifest');
  const row=value as Partial<Manifest>, m=manifest(row.bytes ?? -1);
  if(row.format!==m.format||row.chunks!==m.chunks||row.chunkBytes!==m.chunkBytes)
    throw new Error('Invalid save manifest');
  return m;
}
const aborted = () => new DOMException('Checkpoint transaction aborted','AbortError');

// The checkpoints object store is dedicated to exactly one logical slot. Clear and replace all rows
// within ONE readwrite transaction; abort rolls back the manifest AND every chunk (and an old Blob).
export function writeRows(db:IDBDatabase,table:string,slot:string,bytes:Uint8Array) {
  return new Promise<void>((resolve,reject)=>{
    const m=manifest(bytes.byteLength),tx=db.transaction(table,'readwrite'),rows=tx.objectStore(table);
    tx.onabort=()=>reject(tx.error??aborted());tx.oncomplete=()=>resolve();
    try {
      rows.clear();
      for(let i=0;i<m.chunks;i++) {
        const start=i*CHUNK_BYTES,end=Math.min(bytes.byteLength,start+CHUNK_BYTES);
        // Never put a subarray: structured clone may capture its entire backing ArrayBuffer.
        rows.put(bytes.slice(start,end).buffer,chunkKey(i));
      }
      rows.put(m,slot);
    } catch(error) { try{tx.abort();}catch{}reject(error); }
  });
}

// All new rows are read under one consistent readonly transaction. A missing chunk is corruption,
// never an absent save. Legacy Blob reading stays outside the transaction, in the old format only.
export function readRows(db:IDBDatabase,table:string,slot:string):Promise<Uint8Array|Blob|undefined> {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(table,'readonly'),rows=tx.objectStore(table);
    let value:Uint8Array|Blob|undefined,error:unknown;
    tx.onabort=()=>reject(error??tx.error??aborted());
    tx.oncomplete=()=>error===undefined?resolve(value):reject(error);
    const fail=(cause:unknown)=>{error=cause;try{tx.abort();}catch{reject(cause);}};
    const root=rows.get(slot);
    root.onsuccess=()=>{
      try {
        const data:unknown=root.result;
        if(data===undefined||data instanceof Blob){value=data;return;}
        const m=verify(data),bytes=new Uint8Array(m.bytes);
        for(let i=0;i<m.chunks;i++){
          const part=rows.get(chunkKey(i));
          part.onsuccess=()=>{
            if(error!==undefined)return;
            try {
              const raw:unknown=part.result,start=i*CHUNK_BYTES,expected=Math.min(CHUNK_BYTES,m.bytes-start);
              if(!(raw instanceof ArrayBuffer)||raw.byteLength!==expected)
                throw new Error(`Missing or invalid chunk ${i}`);
              bytes.set(new Uint8Array(raw),start);
            }catch(cause){fail(cause);}
          };
        }
        value=bytes;
      }catch(cause){fail(cause);}
    };
  });
}
