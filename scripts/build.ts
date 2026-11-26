// Bundle the CLI into one ESM file: dist/ag-phone.mjs. The indicator data
// stays in data/ next to dist/ (see src/paths.ts), so it can be updated
// without rebuilding.
import { build } from 'esbuild';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

if (existsSync(`${root}dist`)) rmSync(`${root}dist`, { recursive: true, force: true });

await build({
  entryPoints: [`${root}src/bin.ts`],
  outfile: `${root}dist/ag-phone.mjs`,
  bundle: true,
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
