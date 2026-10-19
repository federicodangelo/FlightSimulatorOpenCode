// Preview entry: statically serve the built dist/ over http (http://localhost:4173).
// Double-clicking dist/index.html cannot work: the bundle is an ES module (file://
// pages have origin 'null', so module scripts and css are CORS-blocked) and the
// chunk worker boots from a blob: URL, which is also blocked off a file:// page.
const port = Number(process.env.PORT ?? 4173);
const root = new URL('../dist/', import.meta.url);

const server = Bun.serve({
  port,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    const rel = path === '/' ? 'index.html' : decodeURIComponent(path.slice(1));
    const target = new URL(rel, root);
    if (!target.pathname.startsWith(root.pathname)) {
      return new Response('not found', { status: 404 });
    }
    const file = Bun.file(target);
    if (!(await file.exists())) return new Response('not found', { status: 404 });
    return new Response(file);
  },
});

if (!(await Bun.file(new URL('index.html', root)).exists())) {
  console.error('dist/index.html missing - run `bun run build` first');
  process.exit(1);
}
console.log(`dist preview: http://localhost:${server.port}`);
