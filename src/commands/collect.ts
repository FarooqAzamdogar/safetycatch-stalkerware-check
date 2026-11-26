import path from 'node:path';
import { collectSnapshot, DeviceLostError } from '../collect/collector.ts';
import { t } from '../i18n/index.ts';
import { prepareSnapshotDir, SnapshotError } from '../snapshot/snapshot.ts';
import { CliError, connect, type CliIO, type Flags } from './context.ts';

function stamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** `safetycatch-phone collect`: save a read-only snapshot of the phone to a new folder. */
export async function collectCommand(io: CliIO, flags: Flags): Promise<number> {
  const { client, device, adbInfo } = await connect(io, flags);
  const dir = path.resolve(io.cwd, flags.out ?? `safetycatch-phone-snapshot-${stamp(io.now())}`);
  try {
    prepareSnapshotDir(dir);
  } catch (error) {
    if (error instanceof SnapshotError) throw new CliError(t('collect.badDir', { error: error.message }));
    throw error;
  }
  io.stderr(`${t('collect.start')}\n`);
  const deviceInfo: { model?: string; product?: string } = {};
  if (device.model !== undefined) deviceInfo.model = device.model;
  if (device.product !== undefined) deviceInfo.product = device.product;
  try {
    await collectSnapshot({
      client,
      serial: device.serial,
      deep: flags.deep,
      outDir: dir,
      now: io.now,
      onProgress: (key) => io.stderr(`  - ${t(key)}\n`),
      adbInfo,
      deviceInfo,
    });
  } catch (error) {
    if (error instanceof DeviceLostError) {
      io.stderr(`${t('collect.deviceLost', { error: error.message })}\n`);
      io.stdout(`${t('collect.done', { dir })}\n`);
      return 1;
    }
    throw error;
  }
  io.stdout(`${t('collect.done', { dir })}\n${t('collect.doneNote', { dir })}\n`);
  return 0;
}
