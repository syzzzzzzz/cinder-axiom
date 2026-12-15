import { encodeDungeonFrame, type DungeonFrame } from './DungeonFrameEncoding';

export type EncodedFrame = Uint8Array | null;
self.onmessage = async ({ data }: MessageEvent<DungeonFrame>) => {
  try {
    const packet = await encodeDungeonFrame(data);
    self.postMessage(packet, { transfer: [packet.buffer] });
  } catch {
    self.postMessage(null);
  }
};
