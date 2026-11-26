import { capText, toLines } from '../util/text.ts';
import { isApkPath, isPackageName } from '../util/validate.ts';

export interface PmPackageLine {
  pkg: string;
  path?: string;
  installer?: string | null;
  uid?: number;
  versionCode?: string;
}

export interface PmListResult {
  packages: Map<string, PmPackageLine>;
  malformedLines: number;
  /** pm printed an error such as "Unknown option" or "Error: ...". */
  error?: string;
  truncated: boolean;
}

/**
 * Parse any variant of `pm list packages`:
 *   package:com.example
 *   package:/data/app/~~x==/com.example-y==/base.apk=com.example
 *   package:com.example  installer=com.android.vending
 *   package:com.example uid:10123 versionCode:42
 * Option order and spacing differ between Android versions.
 */
export function parsePmList(output: string): PmListResult {
  const capped = capText(output, 16 * 1024 * 1024);
  const packages = new Map<string, PmPackageLine>();
  let malformedLines = 0;
  let error: string | undefined;
  for (const rawLine of toLines(capped.text)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    if (!line.startsWith('package:')) {
      if (/^(Error|Exception|Unknown option|java\.|Failure|cmd: )/i.test(line) || /not found|Unknown option/i.test(line)) {
        error ??= line.slice(0, 200);
      } else {
        malformedLines++;
      }
      continue;
    }
    const tokens = line.slice('package:'.length).split(/\s+/);
    const first = tokens[0] ?? '';
    let pkg = first;
    let apkPath: string | undefined;
    if (first.startsWith('/')) {
      const eq = first.lastIndexOf('=');
      if (eq <= 0) {
        malformedLines++;
        continue;
      }
      apkPath = first.slice(0, eq);
      pkg = first.slice(eq + 1);
    }
    // Every extra token must be a known option; anything else means the line is not pm output.
    const extrasOk = tokens.slice(1).every((tok) => /^(installer=|uid:|versionCode:)/.test(tok));
    if (!isPackageName(pkg) || !extrasOk) {
      malformedLines++;
      continue;
    }
    const entry: PmPackageLine = { pkg };
    if (apkPath !== undefined && isApkPath(apkPath)) entry.path = apkPath;
    for (const token of tokens.slice(1)) {
      if (token.startsWith('installer=')) {
        const value = token.slice('installer='.length);
        entry.installer = value === 'null' || value.length === 0 ? null : isPackageName(value) ? value : null;
      } else if (token.startsWith('uid:')) {
        const n = Number.parseInt(token.slice(4), 10);
        if (Number.isFinite(n)) entry.uid = n;
      } else if (token.startsWith('versionCode:')) {
        entry.versionCode = token.slice('versionCode:'.length).slice(0, 32);
      }
    }
    const existing = packages.get(pkg);
    packages.set(pkg, existing ? { ...existing, ...entry } : entry);
  }
  const result: PmListResult = { packages, malformedLines, truncated: capped.truncated };
  if (error !== undefined) result.error = error;
  return result;
}
