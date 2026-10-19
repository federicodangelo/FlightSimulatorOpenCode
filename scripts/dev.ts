// Dev entry: watch the worker bundle next to the hot-reloading page server.
const exec = process.execPath;

const workerBuild = Bun.spawn({
  cmd: [
    exec,
    'build',
    'src/render/chunk.worker.ts',
    '--target',
    'browser',
    '--format',
    'iife',
    '--outfile',
    'gen/chunk.worker.gen.txt',
    '--minify',
    '--watch',
  ],
  stdout: 'inherit',
  stderr: 'inherit',
});

const page = Bun.spawn({
  cmd: [exec, '--hot', 'index.html'],
  stdout: 'inherit',
  stderr: 'inherit',
});

const shutdown = () => {
  workerBuild.kill();
  page.kill();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

page.exited.then((code) => {
  workerBuild.kill();
  process.exit(code);
});
