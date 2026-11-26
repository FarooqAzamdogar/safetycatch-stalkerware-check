import path from 'node:path';
import { t } from '../i18n/index.ts';
import { LINKS } from '../i18n/links.ts';
import { DownloadError, updateIndicators } from '../iocs/update.ts';
import { IndicatorFormatError } from '../iocs/indicators.ts';
import { defaultDataDir, UPDATED_INDICATORS_FILE } from '../paths.ts';
import { CliError, type CliIO, type Flags } from './context.ts';

/** `safetycatch-phone update-iocs`: the only command that uses the network. */
export async function updateIocsCommand(io: CliIO, flags: Flags): Promise<number> {
  const dataDir = flags.dataDir ?? defaultDataDir({ env: io.env, platform: io.platform, homedir: io.homedir });
  const outputFile = flags.output !== undefined ? path.resolve(io.cwd, flags.output) : path.join(dataDir, UPDATED_INDICATORS_FILE);
  io.stderr(`${t('update.start')}\n`);
  try {
    const result = await updateIndicators({ fetch: io.fetch, now: io.now, outputFile });
    const src = result.set.source;
    io.stdout(
      `${t('update.done', {
        apps: src.stats.apps,
        packages: src.stats.packages,
        commit: src.commit?.slice(0, 12) ?? 'master',
        date: (src.commitDate ?? src.retrievedAt).slice(0, 10),
      })}\n${t('update.savedTo', { file: result.writtenTo })}\n${t('update.attribution', { url: LINKS.echap })}\n`,
    );
    if (result.usedBranchFallback) io.stderr(`${t('update.fallback')}\n`);
    return 0;
  } catch (error) {
    if (error instanceof DownloadError || error instanceof IndicatorFormatError) {
      throw new CliError(t('update.failed', { error: error.message }));
    }
    throw error;
  }
}
