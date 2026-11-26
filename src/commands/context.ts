import type { ExecFn } from '../adb/exec.ts';
import { adbDevices, adbVersion, type AdbClient } from '../adb/client.ts';
import type { AdbDevice } from '../adb/devices.ts';
import { findAdb, type FindAdbResult } from '../adb/find-adb.ts';
import { t } from '../i18n/index.ts';
import { LINKS } from '../i18n/links.ts';
import type { FetchFn } from '../iocs/update.ts';

/** Everything the CLI touches in the outside world, so tests can replace it. */
export interface CliIO {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  stdoutIsTTY: boolean;
  columns: number;
  env: Readonly<Record<string, string | undefined>>;
  platform: NodeJS.Platform;
  homedir: string;
  cwd: string;
  exec: ExecFn;
  fetch: FetchFn;
  now: () => Date;
  isFile: (p: string) => boolean;
}

export interface Flags {
  adb?: string;
  serial?: string;
  out?: string;
  snapshot?: string;
  json: boolean;
  html?: string;
  deep: boolean;
  iocs?: string;
  recentDays: number;
  dataDir?: string;
  output?: string;
  color: boolean;
}

export class CliError extends Error {
  readonly exitCode: number;
  constructor(message: string, exitCode = 1) {
    super(message);
    this.name = 'CliError';
    this.exitCode = exitCode;
  }
}

export function locateAdb(io: CliIO, flags: Flags): FindAdbResult {
  return findAdb(flags.adb, { env: io.env, platform: io.platform, homedir: io.homedir, isFile: io.isFile });
}

export function adbProblemMessage(found: FindAdbResult, flags: Flags): string {
  if (found.rejected === 'script-not-supported') return t('doctor.adbRejectedScript');
  if (found.rejected === 'not-found') return t('doctor.adbRejectedMissing', { path: flags.adb ?? '' });
  return t('doctor.adbMissing', { url: LINKS.platformTools });
}

/** Explain a device state in plain language, or undefined when the device is ready. */
export function deviceStateMessage(device: AdbDevice): string | undefined {
  switch (device.state) {
    case 'device':
      return undefined;
    case 'unauthorized':
    case 'authorizing':
      return t('doctor.unauthorized');
    case 'offline':
    case 'connecting':
      return t('doctor.offline');
    case 'no-permissions':
      return t('doctor.noPermissions', { url: LINKS.deviceSetup });
    default:
      return t('doctor.otherState', { state: device.rawState });
  }
}

export interface ConnectedDevice {
  client: AdbClient;
  device: AdbDevice;
  adbInfo: { protocol?: string; release?: string };
}

/** Find adb, check it runs, and pick exactly one ready phone. Throws CliError with advice otherwise. */
export async function connect(io: CliIO, flags: Flags): Promise<ConnectedDevice> {
  const found = locateAdb(io, flags);
  if (!found.found) throw new CliError(adbProblemMessage(found, flags));
  const client: AdbClient = { adbPath: found.found.path, exec: io.exec };
  const version = await adbVersion(client);
  if (!version.ok) {
    const why = version.result.spawnError ?? (version.result.stderr.trim() || version.result.stdout.trim() || 'no output');
    throw new CliError(t('doctor.adbBroken', { error: why.slice(0, 200) }));
  }
  const { devices } = await adbDevices(client);
  const device = pickDevice(devices, flags.serial);
  const adbInfo: { protocol?: string; release?: string } = {};
  if (version.protocol !== undefined) adbInfo.protocol = version.protocol;
  if (version.release !== undefined) adbInfo.release = version.release;
  return { client, device, adbInfo };
}

export function pickDevice(devices: readonly AdbDevice[], serial: string | undefined): AdbDevice {
  if (devices.length === 0) throw new CliError(t('doctor.noDevice', { devOptions: LINKS.devOptions, oemUsb: LINKS.oemUsb }));
  let chosen: AdbDevice | undefined;
  if (serial !== undefined) {
    chosen = devices.find((d) => d.serial === serial);
    if (!chosen) throw new CliError(t('doctor.serialNotFound', { serial, list: devices.map((d) => d.serial).join(', ') }));
  } else if (devices.length > 1) {
    throw new CliError(t('doctor.multiple', { list: devices.map((d) => `${d.serial} (${d.model ?? d.rawState})`).join(', ') }));
  } else {
    chosen = devices[0];
  }
  if (!chosen) throw new CliError(t('doctor.noDevice', { devOptions: LINKS.devOptions, oemUsb: LINKS.oemUsb }));
  const problem = deviceStateMessage(chosen);
  if (problem !== undefined) throw new CliError(problem);
  return chosen;
}
