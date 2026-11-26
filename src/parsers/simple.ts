import { capText, toLines } from '../util/text.ts';
import { isPackageName, isSha256Hex, isThirdPartyApkPath, parseComponent } from '../util/validate.ts';

// Small parsers for short command outputs. Each returns a `status` so the
// rules can tell "nothing found" apart from "could not check".

export type ReadStatus = 'ok' | 'denied' | 'unsupported' | 'error';

const DENIED_RE = /Permission denied|Permission Denial|not allowed|SecurityException/i;
const UNSUPPORTED_RE = /Unknown (option|command)|not found|Can't find service|No such (service|command)|inaccessible or not found|Unknown operation string/i;

function statusFromError(text: string): ReadStatus | undefined {
  if (DENIED_RE.test(text)) return 'denied';
  if (UNSUPPORTED_RE.test(text)) return 'unsupported';
  return undefined;
}

// ---------------------------------------------------------------------------
// dumpsys deviceidle whitelist (battery optimisation exemptions)

export interface DeviceIdleResult {
  status: ReadStatus;
  /** Exempted by the user (or an app that asked the user). */
  user: Set<string>;
  /** Exempted by the system image. */
  system: Set<string>;
}

export function parseDeviceIdleWhitelist(output: string): DeviceIdleResult {
  const result: DeviceIdleResult = { status: 'ok', user: new Set(), system: new Set() };
  const text = capText(output, 4 * 1024 * 1024).text;
  let legacySection: 'user' | 'system' | undefined;
  let sawAnything = false;
  for (const raw of toLines(text)) {
    const line = raw.trim();
    if (line.length === 0) continue;
    const m = /^([a-z-]{1,32}),([A-Za-z0-9_.]{1,255}),(-?\d{1,10})$/.exec(line);
    if (m && m[1] !== undefined && m[2] !== undefined && isPackageName(m[2])) {
      sawAnything = true;
      (m[1] === 'user' ? result.user : result.system).add(m[2]);
      continue;
    }
    // Older layout from the full dump: "Whitelist user apps:" + indented names.
    if (/^Whitelist user apps:/i.test(line)) {
      legacySection = 'user';
      sawAnything = true;
      continue;
    }
    if (/^Whitelist (system|\(except idle\) system) apps:/i.test(line)) {
      legacySection = 'system';
      sawAnything = true;
      continue;
    }
    if (/:$/.test(line)) {
      legacySection = undefined;
      continue;
    }
    if (legacySection !== undefined && isPackageName(line)) {
      (legacySection === 'user' ? result.user : result.system).add(line);
      continue;
    }
    const err = statusFromError(line);
    if (err) result.status = err;
  }
  if (!sawAnything && result.status === 'ok' && text.trim().length > 0) result.status = 'error';
  return result;
}

// ---------------------------------------------------------------------------
// appops query-op --user 0 <OP> allow

export interface AppOpsQueryResult {
  status: ReadStatus;
  packages: Set<string>;
}

export function parseAppOpsQuery(output: string): AppOpsQueryResult {
  const result: AppOpsQueryResult = { status: 'ok', packages: new Set() };
  for (const raw of toLines(capText(output, 4 * 1024 * 1024).text)) {
    const line = raw.trim();
    if (line.length === 0 || /^No operations\.?$/i.test(line)) continue;
    if (isPackageName(line) && line.includes('.')) {
      result.packages.add(line);
      continue;
    }
    const err = statusFromError(line);
    result.status = err ?? 'error';
  }
  return result;
}

// ---------------------------------------------------------------------------
// cmd package query-activities -a MAIN -c LAUNCHER (with or without --brief)

export interface LauncherResult {
  status: ReadStatus;
  packages: Set<string>;
}

export function parseLauncherActivities(output: string): LauncherResult {
  const result: LauncherResult = { status: 'ok', packages: new Set() };
  const text = capText(output, 16 * 1024 * 1024).text;
  let valid = false;
  for (const raw of toLines(text)) {
    const line = raw.trim();
    if (line.length === 0) continue;
    if (/^\d+ activities found:?$/i.test(line) || /^No activities found/i.test(line) || /^Activity #\d+:?$/.test(line)) {
      valid = true;
      continue;
    }
    const comp = parseComponent(line);
    if (comp) {
      valid = true;
      result.packages.add(comp.pkg);
      continue;
    }
    const pn = /^packageName=([A-Za-z0-9_.]{1,255})$/.exec(line);
    if (pn && pn[1] !== undefined && isPackageName(pn[1])) {
      valid = true;
      result.packages.add(pn[1]);
      continue;
    }
    const err = statusFromError(line);
    if (err) result.status = err;
    else if (/^(Error|Exception)/i.test(line)) result.status = 'error';
  }
  if (!valid && result.status === 'ok') result.status = 'error';
  return result;
}

// ---------------------------------------------------------------------------
// ls /data/misc/user/0/cacerts-added (user-installed CA certificates)

export interface UserCaResult {
  /** ok = folder listed; absent = folder missing or hidden; denied = not readable (usual without root). */
  status: ReadStatus | 'absent';
  files: string[];
}

export function parseUserCaListing(output: string, exitCode?: number | null): UserCaResult {
  const text = capText(output, 1024 * 1024).text;
  if (DENIED_RE.test(text)) return { status: 'denied', files: [] };
  if (/No such file or directory/i.test(text)) return { status: 'absent', files: [] };
  const files: string[] = [];
  for (const raw of toLines(text)) {
    const line = raw.trim();
    if (line.length === 0) continue;
    // Android stores CA files as <subject-hash>.<n>
    if (/^[0-9a-f]{8}\.\d{1,3}$/.test(line)) files.push(line);
    else return { status: 'error', files: [] };
  }
  if (exitCode !== undefined && exitCode !== null && exitCode !== 0 && files.length === 0) return { status: 'error', files: [] };
  return { status: 'ok', files };
}

// ---------------------------------------------------------------------------
// ls /sys/class/net (network interface names only)

export interface NetInterfacesResult {
  status: ReadStatus;
  interfaces: string[];
  vpnInterfaces: string[];
}

const VPN_IFACE_RE = /^(tun|ppp|ipsec|wg|tap|utun|vpn)[0-9a-z_-]{0,12}$/i;

export function parseNetInterfaces(output: string): NetInterfacesResult {
  const text = capText(output, 1024 * 1024).text;
  if (DENIED_RE.test(text)) return { status: 'denied', interfaces: [], vpnInterfaces: [] };
  if (/^ls:|No such file|cannot access|not found/im.test(text)) return { status: 'error', interfaces: [], vpnInterfaces: [] };
  const interfaces: string[] = [];
  for (const token of text.split(/\s+/)) {
    if (/^[A-Za-z0-9_.-]{1,32}$/.test(token)) interfaces.push(token);
  }
  if (interfaces.length === 0) return { status: 'error', interfaces, vpnInterfaces: [] };
  return { status: 'ok', interfaces, vpnInterfaces: interfaces.filter((i) => VPN_IFACE_RE.test(i)) };
}

// ---------------------------------------------------------------------------
// dumpsys vpn_management (Android 12+): "VPNs:" then "<user>: <package>"

export interface VpnResult {
  status: ReadStatus;
  /** VPN app per user (only real apps; "[Legacy VPN]" placeholder excluded). */
  vpnPackages: Map<number, string>;
}

export function parseVpnManagement(output: string): VpnResult {
  const result: VpnResult = { status: 'ok', vpnPackages: new Map() };
  const text = capText(output, 4 * 1024 * 1024).text;
  const err = statusFromError(text.split('\n', 3).join(' '));
  if (err) return { ...result, status: err };
  let inVpns = false;
  let sawHeader = false;
  for (const raw of toLines(text)) {
    const line = raw.trim();
    if (line === 'VPNs:') {
      inVpns = true;
      sawHeader = true;
      continue;
    }
    if (!inVpns) continue;
    const m = /^(\d{1,6}): (\S{1,255})$/.exec(line);
    if (m && m[1] !== undefined && m[2] !== undefined && isPackageName(m[2])) {
      result.vpnPackages.set(Number.parseInt(m[1], 10), m[2]);
    }
  }
  if (!sawHeader) result.status = 'error';
  return result;
}

// ---------------------------------------------------------------------------
// service list → service names

export interface ServiceListResult {
  status: ReadStatus;
  names: Set<string>;
}

export function parseServiceList(output: string): ServiceListResult {
  const names = new Set<string>();
  for (const raw of toLines(capText(output, 4 * 1024 * 1024).text)) {
    const m = /^\s*\d{1,5}\s+([A-Za-z0-9_.\-/@]{1,200}): \[/.exec(raw);
    if (m && m[1] !== undefined) names.add(m[1]);
  }
  return { status: names.size > 0 ? 'ok' : 'error', names };
}

// ---------------------------------------------------------------------------
// which su

export interface SuResult {
  status: ReadStatus;
  paths: string[];
}

export function parseWhichSu(output: string): SuResult {
  const paths: string[] = [];
  for (const raw of toLines(capText(output, 64 * 1024).text)) {
    const line = raw.trim();
    if (/^\/[A-Za-z0-9_./-]{1,200}\/su$/.test(line)) paths.push(line);
  }
  return { status: 'ok', paths };
}

// ---------------------------------------------------------------------------
// --deep: sha256sum <apk paths>

export interface ApkHashResult {
  /** APK path → lower-case SHA-256. */
  hashes: Map<string, string>;
  errors: number;
}

export function parseSha256sum(output: string): ApkHashResult {
  const result: ApkHashResult = { hashes: new Map(), errors: 0 };
  for (const raw of toLines(capText(output, 16 * 1024 * 1024).text)) {
    const line = raw.trim();
    if (line.length === 0) continue;
    const m = /^([0-9a-fA-F]{64})\s+\*?(\/\S{1,450})$/.exec(line);
    if (m && m[1] !== undefined && m[2] !== undefined && isSha256Hex(m[1]) && isThirdPartyApkPath(m[2])) {
      result.hashes.set(m[2], m[1].toLowerCase());
    } else {
      result.errors++;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// date +%s and date +%Y-%m-%dT%H:%M:%S%z

export interface DeviceTime {
  epochMs?: number;
  /** Local wall-clock time on the phone, "YYYY-MM-DD HH:MM:SS". */
  local?: string;
  /** UTC offset like "+0100". */
  offset?: string;
}

export function parseDeviceTime(epochOutput: string | undefined, localOutput: string | undefined): DeviceTime {
  const t: DeviceTime = {};
  const epoch = epochOutput?.trim();
  if (epoch !== undefined && /^\d{9,11}$/.test(epoch)) t.epochMs = Number.parseInt(epoch, 10) * 1000;
  const local = localOutput?.trim();
  const m = local === undefined ? null : /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})([+-]\d{4})?$/.exec(local);
  if (m && m[1] !== undefined && m[2] !== undefined) {
    t.local = `${m[1]} ${m[2]}`;
    if (m[3] !== undefined) t.offset = m[3];
  }
  return t;
}
