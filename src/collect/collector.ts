import { adbShell, type AdbClient } from '../adb/client.ts';
import type { ExecResult } from '../adb/exec.ts';
import { SETTINGS_KEYS, SHA256_BATCH, type SettingsNamespace } from '../adb/policy.ts';
import type { MessageKey } from '../i18n/index.ts';
import { cleanSettingsOutput, encodeSettingValue } from '../parsers/settings.ts';
import { parsePmList } from '../parsers/pm-list.ts';
import { newManifest, writeManifest, writeStepFiles, sha256OfText, type Snapshot, type SnapshotManifest, type StepOutput, type StepRecord } from '../snapshot/snapshot.ts';
import { isThirdPartyApkPath } from '../util/validate.ts';
import { APK_HASH_STEP, COLLECT_STEPS, SETTINGS_STEP, STEP_IDS } from './steps.ts';

export interface CollectOptions {
  client: AdbClient;
  serial: string;
  deep: boolean;
  /** When set, every output is written into this (already prepared, empty) folder as it arrives. */
  outDir?: string;
  now: () => Date;
  onProgress?: (labelKey: MessageKey) => void;
  adbInfo?: { protocol?: string; release?: string };
  deviceInfo?: { model?: string; product?: string };
}

export class DeviceLostError extends Error {
  /** What was collected before the phone disconnected (also written to disk when collecting to a folder). */
  partial?: Snapshot;
  constructor(message: string) {
    super(message);
    this.name = 'DeviceLostError';
  }
}

const DEVICE_LOST_RE = /device '[^'\n]{0,200}' not found|device offline|no devices\/emulators found|device not found|device unauthorized|^error: closed$/im;

function deviceLost(result: ExecResult): boolean {
  return result.exitCode !== 0 && DEVICE_LOST_RE.test(`${result.stderr}\n${result.stdout}`.slice(0, 2000));
}

/**
 * Run every read-only collection step against one phone. Returns an in-memory
 * snapshot; with `outDir` it also writes raw files, manifest.json and SHA256SUMS.
 */
export async function collectSnapshot(options: CollectOptions): Promise<Snapshot> {
  const { client, serial } = options;
  const manifest: SnapshotManifest = newManifest(serial, options.now(), options.deep);
  if (options.adbInfo?.protocol !== undefined) manifest.adb.protocol = options.adbInfo.protocol;
  if (options.adbInfo?.release !== undefined) manifest.adb.release = options.adbInfo.release;
  if (options.deviceInfo?.model !== undefined) manifest.device.model = options.deviceInfo.model;
  if (options.deviceInfo?.product !== undefined) manifest.device.product = options.deviceInfo.product;
  const outputs = new Map<string, StepOutput>();
  let lastLabel: MessageKey | undefined;

  const progress = (key: MessageKey): void => {
    if (key !== lastLabel) options.onProgress?.(key);
    lastLabel = key;
  };

  const store = (id: string, file: string, command: string[], stdout: string, stderr: string, meta: Omit<StepRecord, 'id' | 'file' | 'command' | 'sha256' | 'bytes'>): void => {
    const record: StepRecord = { id, file, command, ...meta, sha256: sha256OfText(stdout), bytes: Buffer.byteLength(stdout, 'utf8') };
    if (options.outDir !== undefined) {
      const written = writeStepFiles(options.outDir, file, stdout, stderr);
      if (written.stderrFile !== undefined) record.stderrFile = written.stderrFile;
      if (written.stderrSha256 !== undefined) record.stderrSha256 = written.stderrSha256;
    } else if (stderr.length > 0) {
      record.stderrSha256 = sha256OfText(stderr);
    }
    manifest.steps.push(record);
    outputs.set(id, { id, stdout, stderr, record });
  };

  const finish = (): Snapshot => {
    manifest.completedAt = options.now().toISOString();
    if (options.outDir !== undefined) writeManifest(options.outDir, manifest);
    return { origin: { kind: 'live', serial }, manifest, outputs, integrity: { status: 'live', problems: [] } };
  };

  try {
    for (const step of COLLECT_STEPS) {
      progress(step.labelKey);
      const started = Date.now();
      const result = await adbShell(client, serial, step.args, { timeoutMs: step.timeoutMs, maxBufferBytes: step.maxBytes });
      if (deviceLost(result)) throw new DeviceLostError(result.stderr.trim().slice(0, 200) || 'device disconnected');
      const meta: Omit<StepRecord, 'id' | 'file' | 'command' | 'sha256' | 'bytes'> = {
        exitCode: result.exitCode,
        timedOut: result.timedOut,
        truncated: result.truncated,
        durationMs: Date.now() - started,
      };
      if (result.spawnError !== undefined) meta.spawnError = result.spawnError;
      store(step.id, step.file, ['adb', 'shell', ...step.args], result.stdout, result.stderr.slice(0, 64 * 1024), meta);
    }

    // Settings: one `settings get` per allowlisted key, written to one file.
    progress(SETTINGS_STEP.labelKey);
    const started = Date.now();
    const lines: string[] = [];
    let settingsErrors = 0;
    for (const ns of Object.keys(SETTINGS_KEYS) as SettingsNamespace[]) {
      for (const key of SETTINGS_KEYS[ns]) {
        const result = await adbShell(client, serial, ['settings', 'get', ns, key], { timeoutMs: 20_000, maxBufferBytes: 1024 * 1024 });
        if (deviceLost(result)) throw new DeviceLostError(result.stderr.trim().slice(0, 200) || 'device disconnected');
        const errText = result.stderr.trim();
        if (result.exitCode !== 0 || result.timedOut || result.spawnError !== undefined || /Exception|Error:|Permission Denial/.test(result.stdout.slice(0, 300))) {
          settingsErrors++;
          const why = (errText || result.stdout.trim() || (result.timedOut ? 'timed out' : 'failed')).replace(/\s+/g, ' ').slice(0, 160);
          lines.push(`# could not read ${ns}/${key}: ${why}`);
        } else {
          lines.push(`${ns}/${key}=${encodeSettingValue(cleanSettingsOutput(result.stdout).slice(0, 4096))}`);
        }
      }
    }
    store(SETTINGS_STEP.id, SETTINGS_STEP.file, ['adb', 'shell', 'settings', 'get', '<namespace>', '<key>'], `${lines.join('\n')}\n`, '', {
      exitCode: settingsErrors === 0 ? 0 : 1,
      timedOut: false,
      truncated: false,
      durationMs: Date.now() - started,
    });

    if (options.deep) {
      progress(APK_HASH_STEP.labelKey);
      const hashStarted = Date.now();
      const thirdParty = parsePmList(outputs.get(STEP_IDS.pmThirdParty)?.stdout ?? '').packages;
      const withPaths = parsePmList(outputs.get(STEP_IDS.pmPaths)?.stdout ?? '').packages;
      const paths: string[] = [];
      for (const pkg of thirdParty.keys()) {
        const p = withPaths.get(pkg)?.path;
        if (p !== undefined && isThirdPartyApkPath(p)) paths.push(p);
      }
      let out = '';
      let err = '';
      let failed = 0;
      for (let i = 0; i < paths.length; i += SHA256_BATCH) {
        const batch = paths.slice(i, i + SHA256_BATCH);
        const result = await adbShell(client, serial, ['sha256sum', ...batch], { timeoutMs: 300_000, maxBufferBytes: 4 * 1024 * 1024 });
        if (deviceLost(result)) throw new DeviceLostError(result.stderr.trim().slice(0, 200) || 'device disconnected');
        if (result.exitCode !== 0) failed++;
        out += result.stdout;
        err += result.stderr;
      }
      store(APK_HASH_STEP.id, APK_HASH_STEP.file, ['adb', 'shell', 'sha256sum', '<installed app files>'], out, err.slice(0, 64 * 1024), {
        exitCode: failed === 0 ? 0 : 1,
        timedOut: false,
        truncated: false,
        durationMs: Date.now() - hashStarted,
      });
    }
  } catch (error) {
    if (error instanceof DeviceLostError) {
      manifest.aborted = `Collection stopped early: ${error.message}`;
      error.partial = finish();
      throw error;
    }
    throw error;
  }
  return finish();
}
