import { capText, indentOf, toLines } from '../util/text.ts';
import { isPackageName, parseComponent } from '../util/validate.ts';

// Parser for `dumpsys package` (no arguments). The output is large (often
// 5–30 MB) and its layout drifts between Android versions and OEM builds, so
// the parser is line-based and forgiving: it reads what it recognises,
// ignores what it does not, and reports truncation instead of failing.

export interface PackageUserState {
  installed?: boolean;
  hidden?: boolean;
  suspended?: boolean;
  stopped?: boolean;
  /** 0 default, 1 enabled, 2 disabled, 3 disabled by user, 4 disabled until used. */
  enabled?: number;
  firstInstallTime?: string;
  disabledComponents: Set<string>;
}

export interface DumpsysPackageInfo {
  pkg: string;
  appId?: number;
  codePath?: string;
  versionCode?: string;
  versionName?: string;
  minSdk?: number;
  targetSdk?: number;
  flags: Set<string>;
  privateFlags: Set<string>;
  installer?: string | null;
  initiatingInstaller?: string | null;
  originatingInstaller?: string | null;
  packageSource?: number;
  timeStamp?: string;
  firstInstallTime?: string;
  lastUpdateTime?: string;
  requestedPermissions: Set<string>;
  /** Install-time and runtime permissions granted (runtime: user 0 only). */
  grantedPermissions: Set<string>;
  user0?: PackageUserState;
  /** The block was cut off before it ended. */
  truncated: boolean;
}

export interface ResolverEntry {
  component: string;
  pkg: string;
  cls: string;
  categories: string[];
}

export interface DumpsysPackageResult {
  packages: Map<string, DumpsysPackageInfo>;
  /** Packages listed under "Hidden system packages" (i.e. updated system apps). */
  hiddenSystemPackages: Set<string>;
  activities: Map<string, ResolverEntry[]>;
  services: Map<string, ResolverEntry[]>;
  receivers: Map<string, ResolverEntry[]>;
  looksValid: boolean;
  truncated: boolean;
  error?: string;
}

const PACKAGE_HEADER_RE = /^\s{1,6}Package \[([^\]\s]{1,255})\] \(([0-9a-fA-F]{1,16})\):\s*$/;
const KV_RE = /^([A-Za-z][A-Za-z0-9_]{0,60})=(.*)$/;
const USER_LINE_RE = /^User (\d{1,6}): ?(.*)$/;
const LIST_HEADER_RE = /^(requested permissions|install permissions|runtime permissions|grantedPermissions|declared permissions|disabledComponents|enabledComponents|usesLibraries|usesOptionalLibraries|usesLibraryFiles|usesStaticLibraries|usesSdkLibraries|overlay paths|dynamic libraries|split[A-Za-z ]*|libraries|Queries):\s*$/;
const ACTION_HEADER_RE = /^([A-Za-z0-9_]{1,100}(?:\.[A-Za-z0-9_]{1,100}){1,20}):\s*$/;
const RESOLVER_ENTRY_RE = /^[0-9a-fA-F]{1,16} ([A-Za-z0-9_.]{1,255}\/[A-Za-z0-9_.$]{1,300})(?:\s|$)/;
const CATEGORY_RE = /^Category: "([A-Za-z0-9_.]{1,200})"/;

function parseFlagList(value: string): Set<string> {
  const inner = /^\[(.*)\]$/.exec(value.trim());
  const set = new Set<string>();
  if (!inner || inner[1] === undefined) return set;
  for (const f of inner[1].split(/[\s|,]+/)) if (/^[A-Z0-9_]{1,64}$/.test(f)) set.add(f);
  return set;
}

function cleanInstaller(value: string): string | null {
  const v = value.trim();
  if (v === 'null' || v.length === 0) return null;
  return isPackageName(v) ? v : null;
}

function cleanTime(value: string): string | undefined {
  const v = value.trim();
  return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(v) ? v.replace('T', ' ') : undefined;
}

function parseKvPairs(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const token of text.split(/\s+/)) {
    const eq = token.indexOf('=');
    if (eq > 0) map.set(token.slice(0, eq), token.slice(eq + 1));
  }
  return map;
}

function boolOf(value: string | undefined): boolean | undefined {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

function newPackage(pkg: string): DumpsysPackageInfo {
  return {
    pkg,
    flags: new Set(),
    privateFlags: new Set(),
    requestedPermissions: new Set(),
    grantedPermissions: new Set(),
    truncated: false,
  };
}

type Section = 'packages' | 'hidden' | 'activities' | 'services' | 'receivers' | 'other';

function sectionFor(header: string): Section {
  if (header === 'Packages:') return 'packages';
  if (header === 'Hidden system packages:') return 'hidden';
  if (header === 'Activity Resolver Table:') return 'activities';
  if (header === 'Service Resolver Table:') return 'services';
  if (header === 'Receiver Resolver Table:') return 'receivers';
  return 'other';
}

export function parseDumpsysPackage(output: string): DumpsysPackageResult {
  const capped = capText(output, 160 * 1024 * 1024);
  const result: DumpsysPackageResult = {
    packages: new Map(),
    hiddenSystemPackages: new Set(),
    activities: new Map(),
    services: new Map(),
    receivers: new Map(),
    looksValid: false,
    truncated: capped.truncated,
  };
  const lines = toLines(capped.text);
  const head = lines.slice(0, 5).join('\n');
  if (/Can't find service|Permission Denial|not found/i.test(head) && !lines.some((l) => l === 'Packages:')) {
    result.error = head.slice(0, 200);
  }

  let section: Section = 'other';
  let current: DumpsysPackageInfo | undefined;
  let currentIsHidden = false;
  let listName: string | undefined;
  let listIndent = 0;
  let currentUser: number | undefined;
  let userIndent = 0;
  // Resolver state
  let actionName: string | undefined;
  let actionIndent = 0;
  let lastEntry: ResolverEntry | undefined;

  const finishPackage = (): void => {
    if (current && !currentIsHidden) result.packages.set(current.pkg, current);
    current = undefined;
    listName = undefined;
    currentUser = undefined;
  };

  for (const line of lines) {
    if (line.length === 0) continue;
    const indent = indentOf(line);
    const text = line.slice(indent);

    // Top-level section header, e.g. "Packages:" or "Service Resolver Table:".
    if (indent === 0) {
      if (text.endsWith(':') || text.startsWith('Packages:')) {
        finishPackage();
        section = sectionFor(text.trim());
        actionName = undefined;
        lastEntry = undefined;
      }
      continue;
    }

    if (section === 'packages' || section === 'hidden') {
      const header = PACKAGE_HEADER_RE.exec(line);
      if (header && header[1] !== undefined) {
        finishPackage();
        const pkg = header[1];
        if (!isPackageName(pkg)) continue;
        if (section === 'hidden') {
          result.hiddenSystemPackages.add(pkg);
          currentIsHidden = true;
          current = newPackage(pkg);
        } else {
          currentIsHidden = false;
          current = newPackage(pkg);
          result.looksValid = true;
        }
        continue;
      }
      if (!current || currentIsHidden) continue;
      const pkgInfo = current;

      // End of a list or of a user block when indentation goes back up.
      if (listName !== undefined && indent <= listIndent) listName = undefined;
      if (currentUser !== undefined && indent <= userIndent) currentUser = undefined;

      if (listName !== undefined) {
        const item = text.trim();
        const name = item.split(/[:\s]/, 1)[0] ?? '';
        if (listName === 'requested permissions') {
          if (/^[A-Za-z0-9_.]{1,200}$/.test(name)) pkgInfo.requestedPermissions.add(name);
        } else if (listName === 'install permissions' || listName === 'runtime permissions') {
          const isRuntime = listName === 'runtime permissions';
          if ((!isRuntime || currentUser === 0 || currentUser === undefined) && /granted=true/.test(item)) {
            if (/^[A-Za-z0-9_.]{1,200}$/.test(name)) pkgInfo.grantedPermissions.add(name);
          }
        } else if (listName === 'grantedPermissions') {
          if (/^[A-Za-z0-9_.]{1,200}$/.test(name)) pkgInfo.grantedPermissions.add(name);
        } else if (listName === 'disabledComponents' && currentUser === 0 && pkgInfo.user0) {
          if (/^[A-Za-z0-9_.$]{1,300}$/.test(name)) pkgInfo.user0.disabledComponents.add(name);
        }
        continue;
      }

      const listHeader = LIST_HEADER_RE.exec(text);
      if (listHeader && listHeader[1] !== undefined) {
        listName = listHeader[1];
        listIndent = indent;
        continue;
      }

      const user = USER_LINE_RE.exec(text);
      if (user && user[1] !== undefined) {
        currentUser = Number.parseInt(user[1], 10);
        userIndent = indent;
        if (currentUser === 0) {
          const kv = parseKvPairs(user[2] ?? '');
          const state: PackageUserState = { disabledComponents: new Set() };
          const installed = boolOf(kv.get('installed'));
          if (installed !== undefined) state.installed = installed;
          const hidden = boolOf(kv.get('hidden'));
          if (hidden !== undefined) state.hidden = hidden;
          const suspended = boolOf(kv.get('suspended'));
          if (suspended !== undefined) state.suspended = suspended;
          const stopped = boolOf(kv.get('stopped'));
          if (stopped !== undefined) state.stopped = stopped;
          const enabled = kv.get('enabled');
          if (enabled !== undefined && /^\d$/.test(enabled)) state.enabled = Number.parseInt(enabled, 10);
          const fit = kv.get('firstInstallTime');
          if (fit !== undefined) {
            const t = cleanTime(fit);
            if (t !== undefined) state.firstInstallTime = t;
          }
          pkgInfo.user0 = state;
        }
        continue;
      }

      const kvMatch = KV_RE.exec(text.trim());
      if (!kvMatch || kvMatch[1] === undefined || kvMatch[2] === undefined) continue;
      const key = kvMatch[1];
      const value = kvMatch[2];
      switch (key) {
        case 'appId':
        case 'userId': {
          const n = Number.parseInt(value, 10);
          if (Number.isFinite(n)) pkgInfo.appId = n;
          break;
        }
        case 'codePath':
          pkgInfo.codePath = value.trim().slice(0, 512);
          break;
        case 'versionCode': {
          // "versionCode=123 minSdk=24 targetSdk=33" (several values on one line)
          const kv = parseKvPairs(`versionCode=${value}`);
          const vc = kv.get('versionCode');
          if (vc !== undefined) pkgInfo.versionCode = vc.slice(0, 32);
          const min = Number.parseInt(kv.get('minSdk') ?? '', 10);
          if (Number.isFinite(min)) pkgInfo.minSdk = min;
          const target = Number.parseInt(kv.get('targetSdk') ?? '', 10);
          if (Number.isFinite(target)) pkgInfo.targetSdk = target;
          break;
        }
        case 'versionName':
          pkgInfo.versionName = value.trim().slice(0, 128);
          break;
        case 'flags':
        case 'pkgFlags':
          for (const f of parseFlagList(value)) pkgInfo.flags.add(f);
          break;
        case 'privateFlags':
        case 'privatePkgFlags':
          for (const f of parseFlagList(value)) pkgInfo.privateFlags.add(f);
          break;
        case 'installerPackageName':
          pkgInfo.installer = cleanInstaller(value);
          break;
        case 'initiatingPackageName':
        case 'installInitiatingPackageName':
          pkgInfo.initiatingInstaller = cleanInstaller(value);
          break;
        case 'originatingPackageName':
        case 'installOriginatingPackageName':
          pkgInfo.originatingInstaller = cleanInstaller(value);
          break;
        case 'packageSource': {
          const n = Number.parseInt(value, 10);
          if (Number.isFinite(n)) pkgInfo.packageSource = n;
          break;
        }
        case 'timeStamp': {
          const t = cleanTime(value);
          if (t !== undefined) pkgInfo.timeStamp = t;
          break;
        }
        case 'firstInstallTime': {
          const t = cleanTime(value);
          if (t === undefined) break;
          if (currentUser === 0 && pkgInfo.user0) pkgInfo.user0.firstInstallTime = t;
          else if (currentUser === undefined) pkgInfo.firstInstallTime = t;
          break;
        }
        case 'lastUpdateTime': {
          const t = cleanTime(value);
          if (t !== undefined) pkgInfo.lastUpdateTime = t;
          break;
        }
        default:
          break;
      }
      continue;
    }

    if (section === 'activities' || section === 'services' || section === 'receivers') {
      const table = section === 'activities' ? result.activities : section === 'services' ? result.services : result.receivers;
      if (actionName !== undefined && indent <= actionIndent) {
        actionName = undefined;
        lastEntry = undefined;
      }
      const action = ACTION_HEADER_RE.exec(text);
      if (action && action[1] !== undefined) {
        actionName = action[1];
        actionIndent = indent;
        lastEntry = undefined;
        continue;
      }
      if (actionName === undefined) continue;
      const entry = RESOLVER_ENTRY_RE.exec(text);
      if (entry && entry[1] !== undefined) {
        const comp = parseComponent(entry[1]);
        if (!comp) continue;
        lastEntry = { component: `${comp.pkg}/${comp.cls}`, pkg: comp.pkg, cls: comp.cls, categories: [] };
        const list = table.get(actionName) ?? [];
        if (list.length < 20_000) list.push(lastEntry);
        table.set(actionName, list);
        continue;
      }
      const category = CATEGORY_RE.exec(text);
      if (category && category[1] !== undefined && lastEntry && lastEntry.categories.length < 50) {
        lastEntry.categories.push(category[1]);
      }
    }
  }
  // Real dumps always continue with other sections after "Packages:". If the
  // input ends while still inside it, the output was cut off: keep what we
  // have, but mark the last package (and the whole result) as truncated.
  if (section === 'packages') {
    result.truncated = true;
    if (current && !currentIsHidden) current.truncated = true;
  }
  if (current && !currentIsHidden) result.packages.set(current.pkg, current);
  return result;
}
