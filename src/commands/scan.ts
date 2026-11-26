import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { collectSnapshot, DeviceLostError } from '../collect/collector.ts';
import { STEP_IDS } from '../collect/steps.ts';
import { t } from '../i18n/index.ts';
import { IndicatorIndex } from '../iocs/indicators.ts';
import { indicatorAgeDays, loadIndicators, type LoadedIndicators } from '../iocs/store.ts';
import { buildModel } from '../model/build.ts';
import { defaultDataDir } from '../paths.ts';
import { renderHtml, renderJson } from '../report/html.ts';
import { buildReport, type Report } from '../report/report.ts';
import { renderTerminal } from '../report/terminal.ts';
import { runRules } from '../rules/engine.ts';
import { readSnapshotDir, SnapshotError, type Snapshot } from '../snapshot/snapshot.ts';
import { CliError, connect, type CliIO, type Flags } from './context.ts';

function loadIndicatorSet(io: CliIO, flags: Flags): LoadedIndicators {
  const dataDir = flags.dataDir ?? defaultDataDir({ env: io.env, platform: io.platform, homedir: io.homedir });
  try {
    const opts: { explicitFile?: string; dataDir: string } = { dataDir };
    if (flags.iocs !== undefined) opts.explicitFile = path.resolve(io.cwd, flags.iocs);
    return loadIndicators(opts);
  } catch (error) {
    throw new CliError(t('error.indicators', { error: (error as Error).message }));
  }
}

/** Analyse a snapshot and build the report (pure apart from reading the indicator file). */
export function analyse(snapshot: Snapshot, loaded: LoadedIndicators, options: { recentDays: number; now: Date; deep: boolean }): Report {
  const index = new IndicatorIndex(loaded.set);
  const model = buildModel(snapshot, { indicators: index, recentDays: options.recentDays, hostNow: options.now, deepRequested: options.deep });
  const result = runRules(model);
  const indicators: { set: typeof loaded.set; origin: typeof loaded.origin; path: string; ageDays?: number } = {
    set: loaded.set,
    origin: loaded.origin,
    path: loaded.path,
  };
  const age = indicatorAgeDays(loaded.set, options.now);
  if (age !== undefined) indicators.ageDays = age;
  return buildReport({ model, result, snapshot, indicators, generatedAt: options.now, deep: options.deep || snapshot.manifest?.deep === true || snapshot.outputs.has(STEP_IDS.apkHashes) });
}

/** `safetycatch-phone scan`: analyse a snapshot folder or the connected phone and print a report. */
export async function scanCommand(io: CliIO, flags: Flags): Promise<number> {
  const loaded = loadIndicatorSet(io, flags);
  for (const w of loaded.warnings) io.stderr(`${t('error.indicatorWarning', { warning: w })}\n`);
  let snapshot: Snapshot;
  if (flags.snapshot !== undefined) {
    const dir = path.resolve(io.cwd, flags.snapshot);
    io.stderr(`${t('scan.readingSnapshot', { dir })}\n`);
    try {
      snapshot = readSnapshotDir(dir);
    } catch (error) {
      if (error instanceof SnapshotError) throw new CliError(t('scan.snapshotError', { error: error.message }));
      throw error;
    }
  } else {
    const { client, device, adbInfo } = await connect(io, flags);
    io.stderr(`${t('scan.live')}\n`);
    try {
      snapshot = await collectSnapshot({
        client,
        serial: device.serial,
        deep: flags.deep,
        now: io.now,
        onProgress: (key) => io.stderr(`  - ${t(key)}\n`),
        adbInfo,
      });
    } catch (error) {
      if (error instanceof DeviceLostError && error.partial) {
        io.stderr(`${t('collect.deviceLost', { error: error.message })}\n`);
        snapshot = error.partial;
      } else {
        throw error;
      }
    }
  }
  const report = analyse(snapshot, loaded, { recentDays: flags.recentDays, now: io.now(), deep: flags.deep });
  if (flags.html !== undefined) {
    const file = path.resolve(io.cwd, flags.html);
    try {
      writeFileSync(file, renderHtml(report), 'utf8');
    } catch (error) {
      throw new CliError(t('error.htmlWrite', { error: (error as Error).message }));
    }
    io.stderr(`${t('scan.htmlWritten', { file })}\n`);
  }
  if (flags.json) io.stdout(renderJson(report));
  else io.stdout(renderTerminal(report, { color: flags.color && io.stdoutIsTTY && io.env['NO_COLOR'] === undefined, width: io.columns }));
  return 0;
}
