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
// A single replacement put retains the previous Blob on quota failure/abort.
function transact<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (table: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(TABLE, mode);
    tx.onabort = () => reject(tx.error);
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
    let blob: Blob;
    try {
      if (!(bytes instanceof Uint8Array) || !bytes.byteLength) throw new Error('Empty checkpoint');
      // Blob snapshots the exact view before this call returns, even for a queued write.
      const source = bytes.buffer instanceof ArrayBuffer
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : new Uint8Array(bytes);
      blob = new Blob([source], { type: 'application/octet-stream' });
    } catch {
      return this.enqueue(false, async () => { throw new Error('Invalid checkpoint'); });
    }
    return this.enqueue(false, async db => {
      // A delayed open/queued transaction must not commit a checkpoint for an abandoned intent.
      if (!current()) return false;
      await transact(db, 'readwrite', table => table.put(blob, SLOT));
      this.notify('ready');
      return true;
    });
  }

  loadResult(): Promise<SaveRead> {
    return this.enqueue<SaveRead>({state:'error',error:'Read failed'}, async db => {
      const data: unknown = await transact(db, 'readonly', table => table.get(SLOT));
      if (data === undefined) {
        this.notify('empty');
        return {state:'empty'};
      }
      if (!(data instanceof Blob) || !data.size) throw new Error('Invalid save slot');
      const bytes = new Uint8Array(await data.arrayBuffer());
      if (bytes.length !== data.size) throw new Error('Truncated save slot');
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
      await transact(db, 'readwrite', table => table.delete(SLOT));
      this.notify('empty');
      return true;
    });
  }
}

export const dungeonSaveStore = new DungeonSaveStore();
