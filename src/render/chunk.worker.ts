// Chunk worker entry: bundled to gen/ as an iife and booted from a blob URL
// (Bun cannot bundle URL-referenced workers). The real bake logic lands in a
// later step; for now the entry echoes messages back so boot can be verified.
self.onmessage = (e: MessageEvent) => {
  const ctx = self as unknown as Worker;
  ctx.postMessage({ t: 'pong', echo: e.data });
};
