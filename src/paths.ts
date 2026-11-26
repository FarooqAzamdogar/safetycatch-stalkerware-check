import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCT } from './product.ts';

// This module sits one folder below the package root, exactly like the
// bundled dist/safetycatch-phone.mjs, so "../data" resolves to the same place in
// development (node src/bin.ts) and in the built CLI.
export function pinnedIndicatorsPath(): string {
  return fileURLToPath(new URL('../data/echap-indicators.json', import.meta.url));
}

export interface DataDirEnv {
  env: Readonly<Record<string, string | undefined>>;
  platform: NodeJS.Platform;
  homedir: string;
}

/** Where `update-iocs` stores downloaded indicators (per user, never inside the package). */
export function defaultDataDir(e: DataDirEnv): string {
  const override = e.env['SAFETYCATCH_PHONE_DATA_DIR'];
  if (override && override.length > 0) return override;
  if (e.platform === 'win32') {
    const pw = path.win32;
    const base = e.env['LOCALAPPDATA'] ?? e.env['APPDATA'] ?? pw.join(e.homedir, 'AppData', 'Local');
    return pw.join(base, PRODUCT.id);
  }
  const pp = path.posix;
  if (e.platform === 'darwin') return pp.join(e.homedir, 'Library', 'Application Support', PRODUCT.id);
  const xdg = e.env['XDG_DATA_HOME'];
  return pp.join(xdg && xdg.startsWith('/') ? xdg : pp.join(e.homedir, '.local', 'share'), PRODUCT.id);
}

export const UPDATED_INDICATORS_FILE = 'echap-indicators.json';
