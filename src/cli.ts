import { parseArgs } from 'node:util';
import { collectCommand } from './commands/collect.ts';
import { CliError, type CliIO, type Flags } from './commands/context.ts';
import { doctorCommand } from './commands/doctor.ts';
import { scanCommand } from './commands/scan.ts';
import { updateIocsCommand } from './commands/update-iocs.ts';
import { ReadOnlyPolicyError } from './adb/client.ts';
import { t } from './i18n/index.ts';
import { PRODUCT } from './product.ts';

const COMMANDS = ['doctor', 'collect', 'scan', 'update-iocs', 'help', 'version'] as const;
type Command = (typeof COMMANDS)[number];

/** Which options make sense for which command (anything else is a usage error). */
const ALLOWED: Record<Command, readonly string[]> = {
  doctor: ['adb', 'serial'],
  collect: ['adb', 'serial', 'out', 'deep'],
  scan: ['adb', 'serial', 'snapshot', 'json', 'html', 'deep', 'iocs', 'recent-days', 'data-dir', 'no-color'],
  'update-iocs': ['data-dir', 'output'],
  help: [],
  version: [],
};

function parseNumber(value: string | undefined, name: string, min: number, max: number, fallback: number): number {
  if (value === undefined) return fallback;
  if (!/^\d{1,4}$/.test(value)) throw new CliError(t('error.badNumber', { option: name, min, max }), 2);
  const n = Number.parseInt(value, 10);
  if (n < min || n > max) throw new CliError(t('error.badNumber', { option: name, min, max }), 2);
  return n;
}

export function parseCli(argv: readonly string[]): { command: Command; flags: Flags } {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        adb: { type: 'string' },
        serial: { type: 'string', short: 's' },
        out: { type: 'string' },
        snapshot: { type: 'string' },
        json: { type: 'boolean' },
        html: { type: 'string' },
        deep: { type: 'boolean' },
        iocs: { type: 'string' },
        'recent-days': { type: 'string' },
        'data-dir': { type: 'string' },
        output: { type: 'string' },
        'no-color': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    throw new CliError(`${(error as Error).message}\n${t('cli.usageHint')}`, 2);
  }
  const { values, positionals } = parsed;
  let command: Command;
  if (values.version === true) command = 'version';
  else if (values.help === true || positionals.length === 0) command = 'help';
  else {
    const name = positionals[0] ?? '';
    if (!(COMMANDS as readonly string[]).includes(name)) throw new CliError(`${t('cli.unknownCommand', { command: name })}\n${t('cli.usageHint')}`, 2);
    command = name as Command;
    if (positionals.length > 1) throw new CliError(`${t('cli.unknownCommand', { command: positionals.slice(1).join(' ') })}\n${t('cli.usageHint')}`, 2);
  }
  for (const key of Object.keys(values)) {
    if (key === 'help' || key === 'version') continue;
    if (!ALLOWED[command].includes(key)) throw new CliError(`${t('cli.optionNotFor', { option: key, command })}\n${t('cli.usageHint')}`, 2);
  }
  const flags: Flags = {
    json: values.json === true,
    deep: values.deep === true,
    recentDays: parseNumber(values['recent-days'], 'recent-days', 1, 3650, 30),
    color: values['no-color'] !== true,
  };
  if (values.adb !== undefined) flags.adb = values.adb;
  if (values.serial !== undefined) flags.serial = values.serial;
  if (values.out !== undefined) flags.out = values.out;
  if (values.snapshot !== undefined) flags.snapshot = values.snapshot;
  if (values.html !== undefined) flags.html = values.html;
  if (values.iocs !== undefined) flags.iocs = values.iocs;
  if (values['data-dir'] !== undefined) flags.dataDir = values['data-dir'];
  if (values.output !== undefined) flags.output = values.output;
  return { command, flags };
}

export async function main(argv: readonly string[], io: CliIO): Promise<number> {
  try {
    const { command, flags } = parseCli(argv);
    switch (command) {
      case 'help':
        io.stdout(`${t('cli.help')}\n`);
        return 0;
      case 'version':
        io.stdout(`${PRODUCT.cli} ${PRODUCT.version}\n`);
        return 0;
      case 'doctor':
        return await doctorCommand(io, flags);
      case 'collect':
        return await collectCommand(io, flags);
      case 'scan':
        return await scanCommand(io, flags);
      case 'update-iocs':
        return await updateIocsCommand(io, flags);
    }
  } catch (error) {
    if (error instanceof CliError) {
      io.stderr(`${error.message}\n`);
      return error.exitCode;
    }
    if (error instanceof ReadOnlyPolicyError) {
      io.stderr(`${error.message}\n`);
      return 1;
    }
    io.stderr(`${t('error.unexpected', { error: (error as Error).message ?? String(error) })}\n`);
    return 1;
  }
}
