// Boots the chunk worker from the iife bundle text embedded at build time
// (see scripts/build:worker). Text import needs the *.gen.txt shim in src/gen.d.ts.
import genText from '../../gen/chunk.worker.gen.txt' with { type: 'text' };

export function createChunkWorker(): Worker {
  const url = URL.createObjectURL(new Blob([genText], { type: 'application/javascript' }));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  return worker;
}
