// Clean entry: remove the build output directory so stale hashed bundles from
// older builds cannot pile up in dist/ (bun build never empties --outdir).
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
rmSync(dist, { recursive: true, force: true });
console.log(`cleaned ${dist}`);
