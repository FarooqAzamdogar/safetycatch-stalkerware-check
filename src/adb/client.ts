import type { ExecFn, ExecResult } from './exec.ts';
import { parseAdbDevices, parseAdbVersion, type AdbDevice } from './devices.ts';
import { checkReadOnlyCommand } from './policy.ts';

export interface AdbClient {
  adbPath: string;
  exec: ExecFn;
}

export class ReadOnlyPolicyError extends Error {
  readonly command: readonly string[];
  constructor(command: readonly string[], reason: string) {
    super(`Refused to run a command that is not on the read-only list (${reason}).`);
    this.name = 'ReadOnlyPolicyError';
    this.command = command;
  }
}

const SMALL = 1024 * 1024;

export async function adbVersion(client: AdbClient): Promise<{ ok: boolean; protocol?: string; release?: string; result: ExecResult }> {
  const result = await client.exec(client.adbPath, ['version'], { timeoutMs: 15_000, maxBufferBytes: SMALL });
  const parsed = parseAdbVersion(result.stdout);
  return { ok: result.exitCode === 0 && parsed.protocol !== undefined, ...parsed, result };
}

export async function adbDevices(client: AdbClient): Promise<{ devices: AdbDevice[]; result: ExecResult }> {
  // Starting the adb server for the first time can take a few seconds.
  const result = await client.exec(client.adbPath, ['devices', '-l'], { timeoutMs: 30_000, maxBufferBytes: SMALL });
  return { devices: parseAdbDevices(result.stdout), result };
}

export interface ShellOptions {
  timeoutMs: number;
  maxBufferBytes: number;
}

/**
 * Run one read-only command on the phone: `adb -s SERIAL shell <args...>`.
 * The command is checked against the read-only allowlist first.
 */
export async function adbShell(client: AdbClient, serial: string, args: readonly string[], options: ShellOptions): Promise<ExecResult> {
  const reason = checkReadOnlyCommand(args);
  if (reason !== undefined) throw new ReadOnlyPolicyError(args, reason);
  if (!/^[A-Za-z0-9._:\-[\]%]{1,128}$/.test(serial)) throw new Error('Unexpected device serial format.');
  return client.exec(client.adbPath, ['-s', serial, 'shell', ...args], options);
}
