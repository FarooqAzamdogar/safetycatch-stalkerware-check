import { adbDevices, adbShell, adbVersion } from '../adb/client.ts';
import { parseGetprop } from '../parsers/getprop.ts';
import { t } from '../i18n/index.ts';
import { sanitizeDisplay } from '../util/text.ts';
import { adbProblemMessage, CliError, locateAdb, pickDevice, type CliIO, type Flags } from './context.ts';

/** `safetycatch-phone doctor`: find adb, check the phone, explain any problem in plain words. */
export async function doctorCommand(io: CliIO, flags: Flags): Promise<number> {
  const say = (text: string): void => io.stdout(`${text}\n`);
  say(t('doctor.title'));
  say(t('doctor.safety'));
  say('');
  const found = locateAdb(io, flags);
  if (!found.found) {
    say(adbProblemMessage(found, flags));
    return 1;
  }
  say(t('doctor.adbFound', { path: found.found.path }));
  const client = { adbPath: found.found.path, exec: io.exec };
  const version = await adbVersion(client);
  if (!version.ok) {
    const why = version.result.spawnError ?? (version.result.stderr.trim() || version.result.stdout.trim() || 'no output');
    say(t('doctor.adbBroken', { error: sanitizeDisplay(why, 200) }));
    return 1;
  }
  say(t('doctor.adbVersion', { version: `${version.protocol ?? '?'}${version.release ? ` (${version.release})` : ''}` }));
  const { devices } = await adbDevices(client);
  let device;
  try {
    device = pickDevice(devices, flags.serial);
  } catch (error) {
    if (error instanceof CliError) {
      say(error.message);
      return 1;
    }
    throw error;
  }
  const props = await adbShell(client, device.serial, ['getprop'], { timeoutMs: 20_000, maxBufferBytes: 4 * 1024 * 1024 });
  const parsed = parseGetprop(props.stdout).props;
  const model = [parsed.get('ro.product.manufacturer'), parsed.get('ro.product.model') ?? device.model].filter(Boolean).join(' ');
  say(t('doctor.ready', { model: sanitizeDisplay(model || device.serial, 100), version: sanitizeDisplay(parsed.get('ro.build.version.release') ?? '?', 20) }));
  say(t('doctor.next'));
  return 0;
}
