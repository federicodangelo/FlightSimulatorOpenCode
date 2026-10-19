// Boots chunk workers from the iife bundle text embedded at build time
// (see scripts/build:worker). Text import needs the *.gen.txt shim in src/gen.d.ts.
import genText from '../../gen/chunk.worker.gen.txt' with { type: 'text' };
import type { ChunkPool, FromWorkerMsg, WorkerPort } from './chunkjobs.ts';

export function createChunkWorker(): Worker {
  const url = URL.createObjectURL(new Blob([genText], { type: 'application/javascript' }));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  return worker;
}

export function createChunkPool(count: number): ChunkPool {
  const workers: Worker[] = [];
  const ports: WorkerPort[] = [];
  for (let i = 0; i < count; i++) {
    const w = createChunkWorker();
    workers.push(w);
    ports.push({
      postMessage: (msg, transfer) => {
        if (transfer) w.postMessage(msg, { transfer });
        else w.postMessage(msg);
      },
    });
  }
  return {
    ports,
    onMessage(cb) {
      workers.forEach((w, i) => {
        w.onmessage = (e: MessageEvent) => cb(e.data as FromWorkerMsg, i);
      });
    },
    terminate() {
      for (const w of workers) w.terminate();
    },
  };
}
