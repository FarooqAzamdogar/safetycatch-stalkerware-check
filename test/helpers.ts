import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExecFn, ExecResult } from '../src/adb/exec.ts';
import { analyse } from '../src/commands/scan.ts';
import type { CliIO } from '../src/commands/context.ts';
import { INDICATORS_FORMAT } from '../src/product.ts';
import type { IndicatorSet } from '../src/iocs/indicators.ts';
import { loadIndicators, type LoadedIndicators } from '../src/iocs/store.ts';
import type { AppFact, AppModel, DeviceFact, DeviceModel, SourceId } from '../src/model/types.ts';
import { SOURCE_IDS } from '../src/model/types.ts';
import type { Report } from '../src/report/report.ts';
import { readSnapshotDir, type Snapshot } from '../src/snapshot/snapshot.ts';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const FIXTURES = path.join(ROOT, 'test', 'fixtures');
export const FIXED_NOW = new Date('2026-11-26T09:00:00Z');

export function fixtureDir(name: string): string {
  return path.join(FIXTURES, 'snapshots', name);
}

export function loadFixture(name: string): Snapshot {
  return readSnapshotDir(fixtureDir(name));
}

let pinned: LoadedIndicators | undefined;
/** The indicator copy shipped in data/ (never the user's downloaded copy). */
export function pinnedIndicators(): LoadedIndicators {
  pinned ??= loadIndicators({ dataDir: path.join(ROOT, 'test', 'no-such-dir'), pinnedFile: path.join(ROOT, 'data', 'echap-indicators.json') });
  return pinned;
}

export function scanFixture(name: string, options: { recentDays?: number; deep?: boolean } = {}): Report {
  return analyse(loadFixture(name), pinnedIndicators(), { recentDays: options.recentDays ?? 30, now: FIXED_NOW, deep: options.deep ?? false });
}

/** All rule ids that fired for one app in a report. */
export function appRules(report: Report, pkg: string): string[] {
  return (report.apps.find((a) => a.pkg === pkg)?.findings ?? []).map((f) => f.ruleId).sort();
}

export function deviceRules(report: Report): string[] {
  return report.deviceFindings.map((f) => f.ruleId).sort();
}

/** A small synthetic indicator set for unit tests (independent of the shipped data). */
export function syntheticIndicators(): IndicatorSet {
  return {
    format: INDICATORS_FORMAT,
    source: {
      name: 'Synthetic test indicators',
      repository: 'https://example.org/indicators',
      commit: 'abcdef1234567',
      commitDate: '2026-11-01T00:00:00Z',
      retrievedAt: '2026-11-02T00:00:00Z',
      license: 'CC-BY-4.0',
      attribution: 'Synthetic data for tests',
      changes: 'none',
      files: [],
      stats: { apps: 2, stalkerware: 1, watchware: 1, packages: 3, certificates: 1, samples: 1, skippedPackages: 0, skippedSamples: 0 },
    },
    apps: [
      { name: 'ExampleStalker', aliases: ['StalkerPro'], type: 'stalkerware', packages: ['com.example.stalker', 'com.example.stalker.v2'], certificates: ['A'.repeat(40)] },
      { name: 'ExampleFamilyWatch', aliases: [], type: 'watchware', packages: ['com.example.familywatch'], certificates: [] },
    ],
    samples: [{ sha256: 'b'.repeat(64), pkg: 'com.example.stalker', app: 'ExampleStalker' }],
  };
}

export interface FakeDevice {
  /** Responses keyed by the device-side command, e.g. "getprop" or "settings get global adb_enabled". */
  responses: Map<string, Partial<ExecResult>>;
  calls: string[][];
  exec: ExecFn;
}

export function ok(stdout: string, extra: Partial<ExecResult> = {}): Partial<ExecResult> {
  return { stdout, stderr: '', exitCode: 0, ...extra };
}

/**
 * A fake adb. `adb version` and `adb devices -l` are answered from `host`;
 * `adb -s SERIAL shell ...` from `responses` (default: empty output).
 */
export function fakeAdb(responses: Map<string, Partial<ExecResult>>, host: { devices?: string; version?: string } = {}): FakeDevice {
  const calls: string[][] = [];
  const exec: ExecFn = async (_file, args) => {
    calls.push([...args]);
    const base: ExecResult = { stdout: '', stderr: '', exitCode: 0, timedOut: false, truncated: false };
    if (args[0] === 'version') return { ...base, stdout: host.version ?? 'Android Debug Bridge version 1.0.41\nVersion 37.0.3-14590000\nInstalled as /opt/platform-tools/adb\n' };
    if (args[0] === 'devices') return { ...base, stdout: host.devices ?? 'List of devices attached\nTESTSERIAL01           device usb:1-1 product:a54x model:SM_A546B device:a54x transport_id:1\n\n' };
    if (args[0] === '-s' && args[2] === 'shell') {
      const key = args.slice(3).join(' ');
      const r = responses.get(key);
      return { ...base, ...(r ?? {}) };
    }
    return { ...base, exitCode: 1, stderr: 'unexpected call' };
  };
  return { responses, calls, exec };
}

export function tempDir(prefix = 'agphone-test-'): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export interface CapturedIO extends CliIO {
  out: string[];
  err: string[];
}

export function testIO(overrides: Partial<CliIO> = {}): CapturedIO {
  const out: string[] = [];
  const err: string[] = [];
  return {
    stdout: (s) => out.push(s),
    stderr: (s) => err.push(s),
    stdoutIsTTY: false,
    columns: 100,
    env: {},
    platform: 'linux',
    homedir: '/home/tester',
    cwd: ROOT,
    exec: async () => ({ stdout: '', stderr: '', exitCode: 1, timedOut: false, truncated: false, spawnError: 'ENOENT' }),
    fetch: async () => {
      throw new Error('network disabled in tests');
    },
    now: () => FIXED_NOW,
    isFile: () => false,
    ...overrides,
    out,
    err,
  };
}

/** Build a minimal device model with one app, for rule tests. All data sources count as available. */
export function modelWith(appFacts: Partial<Record<AppFact, boolean | undefined>>, deviceFacts: Partial<Record<DeviceFact, boolean | undefined>> = {}, sourceOverrides: Partial<Record<SourceId, 'ok' | 'missing' | 'partial' | 'not-requested'>> = {}): DeviceModel {
  const app: AppModel = {
    pkg: 'com.example.app',
    system: appFacts.system,
    updatedSystem: false,
    installer: 'com.google.android.packageinstaller',
    initiatingInstaller: undefined,
    installSource: 'package-installer',
    disabled: false,
    dataTruncated: false,
    indicatorMatches: [],
    details: { accessibilityServices: [], notificationListeners: [], deviceAdmins: [], hceServices: [], roles: [], grantedSensitive: [] },
    facts: { ...appFacts },
  };
  const sources = new Map<SourceId, { status: 'ok' | 'missing' | 'partial' | 'not-requested' }>();
  for (const id of SOURCE_IDS) sources.set(id, { status: sourceOverrides[id] ?? 'ok' });
  return {
    info: { sdk: 34 },
    sources,
    apps: new Map([[app.pkg, app]]),
    facts: { ...deviceFacts },
    details: { userCaFiles: [], vpnInterfaces: [], suPaths: [], rootApps: [], bootSignals: [], intrusionLoggingService: false, playProtectValues: [] },
    nowMs: FIXED_NOW.getTime(),
    nowSource: 'phone',
    recentDays: 30,
  };
}
