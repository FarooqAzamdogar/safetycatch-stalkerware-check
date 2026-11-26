import path from 'node:path';

// Finds the adb program. Order: --adb flag, PATH, ANDROID_HOME /
// ANDROID_SDK_ROOT, then a few places people usually unzip platform-tools.
// We never look in the current working directory implicitly (a file planted
// next to a report should not be run), and relative PATH entries are skipped.

export interface FindAdbEnv {
  env: Readonly<Record<string, string | undefined>>;
  platform: NodeJS.Platform;
  homedir: string;
  isFile: (p: string) => boolean;
}

export type AdbSource = 'flag' | 'path' | 'sdk' | 'common';

export interface FoundAdb {
  path: string;
  source: AdbSource;
}

export interface FindAdbResult {
  found?: FoundAdb;
  /** Explains why an explicitly given --adb path was rejected. */
  rejected?: 'not-found' | 'script-not-supported';
  searched: string[];
}

function p(platform: NodeJS.Platform): path.PlatformPath {
  return platform === 'win32' ? path.win32 : path.posix;
}

function adbFileName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'adb.exe' : 'adb';
}

export function candidateLocations(e: FindAdbEnv): { path: string; source: AdbSource }[] {
  const pp = p(e.platform);
  const name = adbFileName(e.platform);
  const out: { path: string; source: AdbSource }[] = [];
  const pathVar = e.env['PATH'] ?? e.env['Path'] ?? '';
  const sep = e.platform === 'win32' ? ';' : ':';
  for (const rawDir of pathVar.split(sep)) {
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
    if (dir.length === 0 || !pp.isAbsolute(dir)) continue;
    out.push({ path: pp.join(dir, name), source: 'path' });
  }
  for (const key of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) {
    const sdk = e.env[key];
    if (sdk && pp.isAbsolute(sdk)) out.push({ path: pp.join(sdk, 'platform-tools', name), source: 'sdk' });
  }
  const home = e.homedir;
  if (home && pp.isAbsolute(home)) {
    if (e.platform === 'win32') {
      const local = e.env['LOCALAPPDATA'];
      if (local && pp.isAbsolute(local)) out.push({ path: pp.join(local, 'Android', 'Sdk', 'platform-tools', name), source: 'sdk' });
    } else if (e.platform === 'darwin') {
      out.push({ path: pp.join(home, 'Library', 'Android', 'sdk', 'platform-tools', name), source: 'sdk' });
    } else {
      out.push({ path: pp.join(home, 'Android', 'Sdk', 'platform-tools', name), source: 'sdk' });
    }
    for (const folder of ['platform-tools', pp.join('Downloads', 'platform-tools'), pp.join('Desktop', 'platform-tools')]) {
      out.push({ path: pp.join(home, folder, name), source: 'common' });
    }
  }
  return out;
}

export function findAdb(explicit: string | undefined, e: FindAdbEnv): FindAdbResult {
  if (explicit !== undefined && explicit.length > 0) {
    const pp = p(e.platform);
    let candidate = explicit;
    if (/\.(bat|cmd|ps1|sh)$/i.test(candidate)) return { rejected: 'script-not-supported', searched: [candidate] };
    // Allow pointing at the platform-tools folder itself.
    if (!e.isFile(candidate)) {
      const inFolder = pp.join(candidate, adbFileName(e.platform));
      if (e.isFile(inFolder)) candidate = inFolder;
      else return { rejected: 'not-found', searched: [explicit, inFolder] };
    }
    return { found: { path: candidate, source: 'flag' }, searched: [candidate] };
  }
  const searched: string[] = [];
  const seen = new Set<string>();
  for (const c of candidateLocations(e)) {
    const key = e.platform === 'win32' ? c.path.toLowerCase() : c.path;
    if (seen.has(key)) continue;
    seen.add(key);
    searched.push(c.path);
    if (e.isFile(c.path)) return { found: c, searched };
  }
  return { searched };
}
