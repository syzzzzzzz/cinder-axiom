import { manifest, readRows, writeRows } from './CheckpointRows';
type SaveStatus = 'unknown' | 'ready' | 'empty' | 'unavailable' | 'error';
type ReadFailure = 'error' | 'unavailable';
export type SaveRead = { state:'ready'; bytes:Uint8Array } | { state:'empty' } | { state:ReadFailure; error:string };
const describe = (error:unknown) => error instanceof Error ? `${error.name}: ${error.message}` : String(error);
const DATABASE = 'cinder-axiom-dungeon';
const TABLE = 'checkpoints';
const SLOT = 'current';

function open(factory: IDBFactory) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = factory.open(DATABASE, 1);
    let blocked = false;
    req.onupgradeneeded = () => req.result.createObjectStore(TABLE);
    req.onblocked = () => {
      blocked = true;
      reject(new Error('Checkpoint database is blocked'));
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      if (blocked) req.result.close();
      else resolve(req.result);
    };
  });
}

// A successful request inside a failed transaction is NOT a successful save.
// Transaction completion, not a successful request, confirms a committed write or clear.
function transact<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (table: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(TABLE, mode);
    tx.onabort = () => reject(tx.error ?? new DOMException('Checkpoint transaction aborted','AbortError'));
    const req = run(tx.objectStore(TABLE));
    tx.oncomplete = () => resolve(req.result);
  });
}

export class DungeonSaveStore {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  private state: SaveStatus = 'unknown';
  private reason?: string;
  constructor(private readonly factory: () => IDBFactory | undefined = () => globalThis.indexedDB) {}

  get status() { return this.state; }
  get lastError() { return this.reason; }
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private notify(status: SaveStatus, error?:string) {
    this.state = status; this.reason=error;
    for (const listener of this.listeners) {
      try { listener(); } catch { /* A detached menu must not invalidate an already committed save. */ }
    }
  }

  private enqueue<T>(fallback: T, work: (db: IDBDatabase) => Promise<T>,
    failed?: (state:ReadFailure,error:string)=>T): Promise<T> {
    const next = this.tail.then(async () => {
      let db: IDBDatabase | undefined;
      try {
        const factory = this.factory();
        if (!factory) throw new Error('No IndexedDB');
        db = await open(factory);
        return await work(db);
      } catch (error) {
        const state=db ? 'error' : 'unavailable', detail=describe(error);
        this.notify(state,detail);
        return failed ? failed(state,detail) : fallback;
      } finally {
        db?.close();
      }
    });
    this.tail = next;
    return next;
  }

  // Check the key only: menu startup never fetches the full dungeon payload.
  refresh() {
    return this.enqueue(false, async db => {
      const found = await transact(db, 'readonly', table => table.count(SLOT));
      this.notify(found ? 'ready' : 'empty');
      return found !== 0;
    });
  }
  save(bytes: Uint8Array, current = () => true): Promise<boolean> {
    let source: Uint8Array;
    try {
      if (!(bytes instanceof Uint8Array) || !bytes.byteLength) throw new Error('Empty checkpoint');
      manifest(bytes.byteLength);
      // Always own the exact input range before waiting on a queued transaction.
      source = new Uint8Array(bytes);
    } catch {
      return this.enqueue(false, async () => { throw new Error('Invalid checkpoint'); });
    }
    return this.enqueue(false, async db => {
      // A delayed open/queued transaction must not commit a checkpoint for an abandoned intent.
      if (!current()) return false;
      await writeRows(db,TABLE,SLOT,source);
      this.notify('ready');
      return true;
    });
  }

  loadResult(): Promise<SaveRead> {
    return this.enqueue<SaveRead>({state:'error',error:'Read failed'}, async db => {
      const data = await readRows(db,TABLE,SLOT);
      if (data === undefined) {
        this.notify('empty');
        return {state:'empty'};
      }
      let bytes:Uint8Array;
      if(data instanceof Blob){
        manifest(data.size); // Keep the historical format readable, with the same PHS3 byte limit.
        bytes=new Uint8Array(await data.arrayBuffer());
        if(bytes.length!==data.size)throw new Error('Truncated save slot');
      }else bytes=data;
      this.notify('ready');
      return {state:'ready',bytes};
    }, (state,error)=>({state,error}));
  }
  async load(): Promise<Uint8Array | null> {
    const result=await this.loadResult();
    return result.state==='ready' ? result.bytes : null;
  }

  clear() {
    return this.enqueue(false, async db => {
      await transact(db, 'readwrite', table => table.clear());
      this.notify('empty');
      return true;
    });
  }
}

export const dungeonSaveStore = new DungeonSaveStore();
