import { t } from '../i18n/index.ts';
import type { Severity } from '../rules/types.ts';
import { sanitizeDisplay, wrap } from '../util/text.ts';
import type { Report, ReportFinding } from './report.ts';

// Plain-text report for the terminal. Colour is optional and never the only
// signal: every severity is also written as a word, e.g. [HIGH].

export interface TerminalOptions {
  color: boolean;
  width: number;
}

const ANSI: Record<Severity | 'heading' | 'dim', string> = {
  critical: '\u001b[1;31m',
  high: '\u001b[31m',
  medium: '\u001b[33m',
  low: '\u001b[36m',
  safe: '\u001b[32m',
  heading: '\u001b[1m',
  dim: '\u001b[2m',
};
const RESET = '\u001b[0m';

export function renderTerminal(report: Report, options: TerminalOptions): string {
  const width = Math.max(50, Math.min(options.width, 110));
  const lines: string[] = [];
  const paint = (style: keyof typeof ANSI, text: string): string => (options.color ? `${ANSI[style]}${text}${RESET}` : text);
  const s = (text: string): string => sanitizeDisplay(text);
  const tag = (sev: Severity): string => paint(sev, `[${t(`severity.tag.${sev}`)}]`);
  const heading = (text: string): void => {
    lines.push('');
    lines.push(paint('heading', text.toUpperCase()));
    lines.push(paint('heading', '-'.repeat(Math.min(text.length, width))));
  };
  const para = (text: string, indent = '  '): void => {
    lines.push(...wrap(s(text), width, indent));
  };
  const bullet = (text: string, indent = '  '): void => {
    const wrapped = wrap(s(text), width - 2, `${indent}  `);
    if (wrapped.length > 0) wrapped[0] = `${indent}- ${(wrapped[0] ?? '').trimStart()}`;
    lines.push(...wrapped);
  };
  const finding = (f: ReportFinding, indent: string): void => {
    lines.push(...wrap(`${tag(f.severity)} ${s(f.title)}`, width + (options.color ? 12 : 0), indent));
    lines.push(...wrap(`(${t(`confidence.${f.confidence}`)})`, width, `${indent}  `).map((l) => paint('dim', l)));
    lines.push(...wrap(`${t('report.whatLabel')}: ${s(f.what)}`, width, `${indent}  `));
    lines.push(...wrap(`${t('report.whyLabel')}: ${s(f.why)}`, width, `${indent}  `));
    lines.push(...wrap(`${t('report.nextLabel')}: ${s(f.next)}`, width, `${indent}  `));
    if (f.link) lines.push(`${indent}  ${f.link.label}: ${f.link.url}`);
    if (f.evidence.length > 0) {
      lines.push(`${indent}  ${t('report.detailsLabel')}:`);
      for (const e of f.evidence) bullet(e, `${indent}    `);
    }
    lines.push('');
  };

  lines.push(paint('heading', `=== ${t('report.title')} ===`));
  lines.push(s(t('report.generated', { tool: report.tool.name, version: report.tool.version, date: report.generatedAt.slice(0, 16).replace('T', ' ') })));
  lines.push(s(report.device.label ? t('report.device', { device: report.device.label }) : t('report.deviceUnknown')));
  if (report.device.androidVersion !== undefined || report.device.sdk !== undefined) {
    lines.push(s(t('report.android', { version: report.device.androidVersion ?? '?', sdk: report.device.sdk ?? '?', patch: report.device.securityPatch ?? '?' })));
  }
  lines.push(s(report.source.kind === 'snapshot' ? t('report.snapshotSource', { path: report.source.path ?? '' }) : t('report.liveSource')));

  heading(report.safety.heading);
  for (const p of report.safety.paragraphs) {
    para(p);
    lines.push('');
  }
  lines.push(`  ${paint('heading', t('report.helpHeading'))}:`);
  for (const link of report.safety.links) {
    bullet(link.label, '  ');
    lines.push(`      ${link.url}`);
  }

  heading(t('report.summaryHeading'));
  if (report.overall === 'none') lines.push(`  ${paint('safe', `[${t('severity.tag.none')}]`)} ${t('report.overallNone')}`);
  else lines.push(`  ${tag(report.overall)} ${t('report.overall', { severity: t(`severity.${report.overall}`) })}`);
  for (const w of report.summary.warnings) para(`! ${w}`);
  para(report.summary.headline);
  para(report.summary.notProof);
  para(report.summary.counts);

  heading(t('report.appsHeading'));
  if (report.apps.length === 0) para(t('report.appsNone'));
  for (const app of report.apps) {
    lines.push(`  ${tag(app.severity)} ${paint('heading', s(app.pkg))}`);
    para(t('report.appSource', { source: app.installSource }), '    ');
    for (const fact of app.facts) para(fact, '    ');
    lines.push('');
    for (const f of app.findings) finding(f, '    ');
  }

  heading(t('report.deviceHeading'));
  if (report.deviceFindings.length === 0) para(t('report.deviceNone'));
  for (const f of report.deviceFindings) finding(f, '  ');

  if (report.goodSigns.length > 0) {
    heading(t('report.goodHeading'));
    for (const f of report.goodSigns) {
      lines.push(...wrap(`${tag('safe')} ${s(f.title)}: ${s(f.what)}`, width + (options.color ? 12 : 0), '  '));
    }
  }

  heading(t('report.notCheckedHeading'));
  if (report.notChecked.length === 0 && report.unreadSources.length === 0) para(t('report.notCheckedNone'));
  if (report.unreadSources.length > 0) para(t('notChecked.sourcesHeading', { sources: report.unreadSources.join(', ') }));
  for (const n of report.notChecked) bullet(n.text);
  for (const m of report.manualChecks) para(m);

  heading(t('report.afterHeading'));
  for (const a of report.after) bullet(a);

  heading(t('report.aboutHeading'));
  for (const a of report.about) bullet(a);

  heading(t('report.limitsHeading'));
  for (const l of report.limits) bullet(l);
  lines.push('');
  return `${lines.join('\n')}\n`;
}
