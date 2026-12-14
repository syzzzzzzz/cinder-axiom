export const QA_TAGS = ['UI遮挡', '操作手感', '物理穿帮', '掉帧卡顿', '音频问题'] as const;
export type QaTag = typeof QA_TAGS[number];
export interface QaRecord {
  at: string;
  tag: QaTag;
  note: string;
  context: unknown;
  errors: ReadonlyArray<{ at: string; kind: string; message: string }>;
  image: Blob | null;
  imageMode: 'device' | 'canvas' | 'unavailable';
  snapshot?: Blob;
  snapshotKind?: 'dungeon' | 'kernel';
  snapshotError?: string;
}

const LIMIT = 64 * 1024 * 1024;
const MAX_RECORDS = 80;
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('cinder-axiom-qa', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('reports', { autoIncrement: true });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

async function transact<T>(
  mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (value: T) => void) => void,
) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('reports', mode);
      let result: T;
      tx.onabort = () => reject(tx.error ?? Error('QA storage limit'));
      tx.oncomplete = () => resolve(result);
      run(tx.objectStore('reports'), value => { result = value; });
    });
  } finally { db.close(); }
}

export const listQa = () => transact<QaRecord[]>('readonly', (store, done) => {
  const req = store.getAll();
  req.onsuccess = () => done(req.result);
});
export const clearQa = () => transact<void>('readwrite', (store, done) => {
  store.clear();
  done();
});
export const addQa = (record: QaRecord) => transact<void>('readwrite', (store, done) => {
  const req = store.getAll();
  req.onsuccess = () => {
    const size = (r: QaRecord) => (r.image?.size ?? 0) + (r.snapshot?.size ?? 0) + 32 * 1024;
    const existing: QaRecord[] = req.result;
    if (existing.length >= MAX_RECORDS || existing.reduce((bytes, r) => bytes + size(r), size(record)) > LIMIT) {
      store.transaction.abort();
      return;
    }
    store.add(record);
    done();
  };
});
