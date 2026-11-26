import { statSync } from 'node:fs';
import os from 'node:os';
import { realExec } from './adb/exec.ts';
import { main } from './cli.ts';
import type { CliIO } from './commands/context.ts';

// Entry point of the `safetycatch-phone` command. All real-world effects are wired here;
// everything else receives them through CliIO so it can be tested offline.

const io: CliIO = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  stdoutIsTTY: process.stdout.isTTY === true,
  columns: process.stdout.columns ?? 88,
  env: process.env,
  platform: process.platform,
  homedir: os.homedir(),
  cwd: process.cwd(),
  exec: realExec,
  fetch: (input, init) => fetch(input, init),
  now: () => new Date(),
  isFile: (p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  },
};

main(process.argv.slice(2), io).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  },
);
