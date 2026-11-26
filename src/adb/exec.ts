import { execFile } from 'node:child_process';

// All external programs run through this one function: child_process.execFile
// (no shell on the computer), with a timeout and an output cap. Tests inject a
// fake ExecFn so nothing here needs a real phone.

export interface ExecOptions {
  timeoutMs: number;
  maxBufferBytes: number;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  /** Process exit code, or null if it was killed or could not start. */
  exitCode: number | null;
  timedOut: boolean;
  /** Output was larger than maxBufferBytes and was cut off. */
  truncated: boolean;
  /** Set when the program could not be started at all (missing file, no permission). */
  spawnError?: string;
}

export type ExecFn = (file: string, args: readonly string[], options: ExecOptions) => Promise<ExecResult>;

interface ExecFileError extends Error {
  code?: string | number | null;
  killed?: boolean;
  signal?: string | null;
}

function toText(value: unknown): string {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (typeof value === 'string') return value;
  return '';
}

export const realExec: ExecFn = (file, args, options) =>
  new Promise<ExecResult>((resolve) => {
    try {
      execFile(
        file,
        [...args],
        {
          timeout: options.timeoutMs,
          maxBuffer: options.maxBufferBytes,
          windowsHide: true,
          encoding: 'buffer',
          killSignal: 'SIGKILL',
          shell: false,
        },
        (error, stdout, stderr) => {
          const out = toText(stdout);
          const err = toText(stderr);
          if (!error) {
            resolve({ stdout: out, stderr: err, exitCode: 0, timedOut: false, truncated: false });
            return;
          }
          const e = error as ExecFileError;
          const truncated = e.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
          const timedOut = !truncated && e.killed === true && e.signal != null;
          if (typeof e.code === 'string' && !truncated) {
            // ENOENT, EACCES, EINVAL (e.g. .bat on Windows), etc.
            resolve({ stdout: out, stderr: err, exitCode: null, timedOut: false, truncated: false, spawnError: e.code });
            return;
          }
          resolve({
            stdout: out,
            stderr: err,
            exitCode: typeof e.code === 'number' ? e.code : null,
            timedOut,
            truncated,
          });
        },
      );
    } catch (error) {
      const code = (error as ExecFileError).code;
      resolve({
        stdout: '',
        stderr: '',
        exitCode: null,
        timedOut: false,
        truncated: false,
        spawnError: typeof code === 'string' ? code : 'SPAWN_FAILED',
      });
    }
  });
