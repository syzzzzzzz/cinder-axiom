// Store-only ZIP with CRC32 and UTF-8 ordered names. Never holds an entire archive as one JS array.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});

async function crc(file: Blob) {
  let checksum = 0xffffffff;
  const reader = file.stream().getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return (checksum ^ 0xffffffff) >>> 0;
    for (let i = 0; i < value.length; i++) checksum = (checksum >>> 8) ^ table[(checksum ^ value[i]) & 255];
  }
}

export async function qaArchive(entries: ReadonlyArray<{ name: string; blob: Blob }>) {
  const data: BlobPart[] = [], index: BlobPart[] = [];
  let offset = 0, indexSize = 0;
  for (const { name, blob } of entries) {
    const utf8 = new TextEncoder().encode(name);
    const checksum = await crc(blob);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x800, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, checksum, true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, utf8.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4, 26));
    central.setUint32(42, offset, true);
    data.push(local.buffer, utf8, blob);
    index.push(central.buffer, utf8);
    offset += 30 + utf8.length + blob.size;
    indexSize += 46 + utf8.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, indexSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...data, ...index, end.buffer], { type: 'application/zip' });
}
