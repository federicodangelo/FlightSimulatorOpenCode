// Boots chunk workers from the iife bundle text embedded at build time
// (see scripts/build:worker). Text import needs the *.gen.txt shim in src/gen.d.ts.
import genText from '../../gen/chunk.worker.gen.txt' with { type: 'text' };
import type { ChunkPool, FromWorkerMsg, WorkerPort } from './chunkjobs.ts';

export function createChunkWorker(): Worker {
  const url = URL.createObjectURL(new Blob([genText], { type: 'application/javascript' }));
  const worker = new Worker(url);
  // Revoking on the same tick races the worker's own fetch of the blob URL:
  // some browsers have not started it yet, and the worker dies on a 404 with no
  // synchronous error here. A later macrotask is after the boot has begun.
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return worker;
}

export function createChunkPool(count: number): ChunkPool {
  const workers: Worker[] = [];
  const ports: WorkerPort[] = [];
  try {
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
  } catch (err) {
    // Half a pool is worse than none: the workers already booted would keep
    // their blob code alive while no scheduler ever posts to them.
    for (const w of workers) w.terminate();
    throw err;
  }
  return {
    ports,
    onMessage(cb) {
      workers.forEach((w, i) => {
        w.onmessage = (e: MessageEvent) => cb(e.data as FromWorkerMsg, i);
      });
    },
    onError(cb) {
      // onerror fires for a blocked blob URL, an uncaught throw that kills the
      // thread or an OOM kill; the worker then answers nothing, so the owner
      // must retire the port instead of waiting on its in-flight jobs.
      workers.forEach((w, i) => {
        w.onerror = () => cb(i);
      });
    },
    terminate() {
      for (const w of workers) w.terminate();
    },
  };
}
