// Bundle the CLI: dist/ag-phone.mjs is a small launcher (src/launcher.ts) that
// turns on Node's compile cache and then imports the CLI bundle (src/bin.ts),
// which esbuild writes to its own file next to it (dist/ag-phone-bin-<hash>.mjs).
// The indicator data stays in data/ next to dist/ (see src/paths.ts), so it can
// be updated without rebuilding.
import { build } from 'esbuild';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

if (existsSync(`${root}dist`)) rmSync(`${root}dist`, { recursive: true, force: true });

await build({
  entryPoints: { 'ag-phone': `${root}src/launcher.ts` },
  outdir: `${root}dist`,
  outExtension: { '.js': '.mjs' },
  chunkNames: 'ag-phone-[name]-[hash]',
  bundle: true,
  splitting: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  legalComments: 'none',
  banner: { js: '#!/usr/bin/env node\n// actionguard-phone. Copyright 2026 The ActionGuard Authors. Apache-2.0.' },
  logLevel: 'info',
});

if (!existsSync(`${root}data/echap-indicators.json`)) {
  throw new Error('data/echap-indicators.json is missing; the CLI needs the pinned indicator copy.');
}
