export const natural = (n: unknown, max = Number.MAX_SAFE_INTEGER) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max ? n : 0;

export function readRecord(key: string): Record<string, unknown> {
  try {
    const data = JSON.parse(globalThis.localStorage?.getItem(key) || '{}');
    if (data && typeof data === 'object' && !Array.isArray(data) && data.schemaVersion === 1) return data;
  } catch { /* Private browsing or a truncated row must not block entry. */ }
  return {};
}

export function writeRecord(key: string, value: object) {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    storage.setItem(key, JSON.stringify({ ...value, schemaVersion: 1 }));
    return true;
  } catch { return false; }
}
