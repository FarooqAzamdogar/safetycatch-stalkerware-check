import { t } from '../i18n/index.ts';
import type { Severity } from '../rules/types.ts';
import { escapeHtml, sanitizeDisplay } from '../util/text.ts';
import type { Report, ReportFinding } from './report.ts';

// Self-contained HTML report: no scripts, no external styles, fonts or
// images, and a Content-Security-Policy that forbids loading anything. All
// text is escaped; device-provided strings are also stripped of control and
// bidi characters. Links only ever come from our own verified list.

const CSS = `
:root{--bg:#ffffff;--fg:#1a1a1a;--muted:#4a4a4a;--card:#f6f6f6;--border:#c8c8c8;--link:#0645ad;
--critical:#8b0000;--high:#b3261e;--medium:#7a4f00;--low:#004f6e;--safe:#1e6b30}
@media (prefers-color-scheme: dark){:root{--bg:#121212;--fg:#ececec;--muted:#c4c4c4;--card:#1e1e1e;--border:#4a4a4a;--link:#9ec5ff;
--critical:#ff8a80;--high:#ffab91;--medium:#ffd54f;--low:#81d4fa;--safe:#a5d6a7}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
main,header,footer{max-width:60rem;margin:0 auto;padding:0 1rem}
header{padding-top:1.5rem}
h1{font-size:1.7rem;margin:.2rem 0}
h2{font-size:1.35rem;margin:2rem 0 .6rem;border-bottom:2px solid var(--border);padding-bottom:.3rem}
h3{font-size:1.1rem;margin:1.2rem 0 .4rem}
h4{font-size:1rem;margin:.8rem 0 .3rem}
a{color:var(--link)}
a:focus,summary:focus,.skip:focus{outline:3px solid var(--link);outline-offset:2px}
.skip{position:absolute;left:-999px;top:0;background:var(--bg);padding:.5rem}
.skip:focus{left:1rem}
.meta{color:var(--muted);margin:.1rem 0}
.safety{border:3px solid var(--high);border-radius:8px;padding:.2rem 1rem 1rem;margin-top:1rem}
.safety h2{border-bottom:none}
.card{background:var(--card);border:1px solid var(--border);border-left-width:6px;border-radius:6px;padding:.4rem 1rem .8rem;margin:.8rem 0}
.badge{display:inline-block;font-weight:700;font-size:.8rem;letter-spacing:.04em;border:2px solid currentColor;border-radius:4px;padding:0 .35rem;margin-right:.4rem;vertical-align:middle}
.sev-critical{color:var(--critical);border-left-color:var(--critical)}
.sev-high{color:var(--high);border-left-color:var(--high)}
.sev-medium{color:var(--medium);border-left-color:var(--medium)}
.sev-low{color:var(--low);border-left-color:var(--low)}
.sev-safe{color:var(--safe);border-left-color:var(--safe)}
.card.sev-critical,.card.sev-high,.card.sev-medium,.card.sev-low,.card.sev-safe{color:var(--fg)}
.finding{border-top:1px solid var(--border);padding-top:.3rem;margin-top:.6rem}
.finding:first-of-type{border-top:none}
.conf{color:var(--muted);font-size:.9rem;margin:.1rem 0 .4rem}
.label{font-weight:700}
ul.evidence{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:.85rem;overflow-wrap:anywhere}
.pkg{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;overflow-wrap:anywhere}
.warning{font-weight:700;color:var(--high)}
footer{color:var(--muted);font-size:.85rem;padding-bottom:2rem;margin-top:2rem}
@media print{.skip{display:none}.safety{border-color:#000}a{color:#000}a::after{content:" (" attr(href) ")";font-size:.8em}}
`;

function e(text: string): string {
  return escapeHtml(sanitizeDisplay(text, 4000));
}

function badge(sev: Severity): string {
  return `<span class="badge sev-${sev}">${e(t(`severity.tag.${sev}`))}</span>`;
}

function findingHtml(f: ReportFinding, level: 'h3' | 'h4'): string {
  const evidence =
    f.evidence.length > 0
      ? `<p class="label">${e(t('report.detailsLabel'))}</p><ul class="evidence">${f.evidence.map((x) => `<li>${e(x)}</li>`).join('')}</ul>`
      : '';
  return `<div class="finding"><${level}>${badge(f.severity)}${e(f.title)}</${level}>
<p class="conf">${e(t(`confidence.${f.confidence}`))}</p>
<p><span class="label">${e(t('report.whatLabel'))}:</span> ${e(f.what)}</p>
<p><span class="label">${e(t('report.whyLabel'))}:</span> ${e(f.why)}</p>
<p><span class="label">${e(t('report.nextLabel'))}:</span> ${e(f.next)}</p>
${f.link ? `<p><a href="${escapeHtml(f.link.url)}" rel="noopener noreferrer" referrerpolicy="no-referrer">${e(f.link.label)}</a></p>` : ''}
${evidence}</div>`;
}

export function renderHtml(report: Report): string {
  const date = report.generatedAt.slice(0, 10);
  const parts: string[] = [];
  parts.push(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>${e(t('report.htmlTitle', { date }))}</title>
<style>${CSS}</style>
</head>
<body>
<a class="skip" href="#summary">${e(t('report.skipLink'))}</a>
<header>
<h1>${e(t('report.title'))}</h1>
<p class="meta">${e(t('report.generated', { tool: report.tool.name, version: report.tool.version, date: report.generatedAt.slice(0, 16).replace('T', ' ') }))}</p>
<p class="meta">${e(report.device.label ? t('report.device', { device: report.device.label }) : t('report.deviceUnknown'))}</p>
${
  report.device.androidVersion !== undefined || report.device.sdk !== undefined
    ? `<p class="meta">${e(t('report.android', { version: report.device.androidVersion ?? '?', sdk: report.device.sdk ?? '?', patch: report.device.securityPatch ?? '?' }))}</p>`
    : ''
}
<p class="meta">${e(report.source.kind === 'snapshot' ? t('report.snapshotSource', { path: report.source.path ?? '' }) : t('report.liveSource'))}</p>
</header>
<main>`);

  // Safety first.
  parts.push(`<section class="safety" aria-labelledby="safety-h"><h2 id="safety-h">${e(report.safety.heading)}</h2>
${report.safety.paragraphs.map((p) => `<p>${e(p)}</p>`).join('\n')}
<h3>${e(t('report.helpHeading'))}</h3>
<ul>${report.safety.links.map((l) => `<li><a href="${escapeHtml(l.url)}" rel="noopener noreferrer" referrerpolicy="no-referrer">${e(l.label)}</a></li>`).join('')}</ul>
</section>`);

  // Summary.
  parts.push(`<section id="summary" aria-labelledby="summary-h"><h2 id="summary-h">${e(t('report.summaryHeading'))}</h2>
<p>${report.overall === 'none' ? `<span class="badge sev-safe">${e(t('severity.tag.none'))}</span><strong>${e(t('report.overallNone'))}</strong>` : `${badge(report.overall)}<strong>${e(t('report.overall', { severity: t(`severity.${report.overall}`) }))}</strong>`}</p>
${report.summary.warnings.map((w) => `<p class="warning">${e(w)}</p>`).join('\n')}
<p>${e(report.summary.headline)}</p>
<p>${e(report.summary.notProof)}</p>
<p>${e(report.summary.counts)}</p>
</section>`);

  // Apps.
  parts.push(`<section aria-labelledby="apps-h"><h2 id="apps-h">${e(t('report.appsHeading'))}</h2>`);
  if (report.apps.length === 0) parts.push(`<p>${e(t('report.appsNone'))}</p>`);
  for (const app of report.apps) {
    parts.push(`<article class="card sev-${app.severity}"><h3>${badge(app.severity)}<span class="pkg">${e(app.pkg)}</span></h3>
<p class="meta">${e(t('report.appSource', { source: app.installSource }))}</p>
${app.facts.map((x) => `<p class="meta">${e(x)}</p>`).join('\n')}
${app.findings.map((f) => findingHtml(f, 'h4')).join('\n')}</article>`);
  }
  parts.push('</section>');

  // Device settings.
  parts.push(`<section aria-labelledby="device-h"><h2 id="device-h">${e(t('report.deviceHeading'))}</h2>`);
  if (report.deviceFindings.length === 0) parts.push(`<p>${e(t('report.deviceNone'))}</p>`);
  for (const f of report.deviceFindings) parts.push(`<div class="card sev-${f.severity}">${findingHtml(f, 'h3')}</div>`);
  parts.push('</section>');

  if (report.goodSigns.length > 0) {
    parts.push(`<section aria-labelledby="good-h"><h2 id="good-h">${e(t('report.goodHeading'))}</h2><ul>${report.goodSigns
      .map((f) => `<li>${badge('safe')}<strong>${e(f.title)}</strong>: ${e(f.what)}</li>`)
      .join('')}</ul></section>`);
  }

  parts.push(`<section aria-labelledby="nc-h"><h2 id="nc-h">${e(t('report.notCheckedHeading'))}</h2>`);
  if (report.notChecked.length === 0 && report.unreadSources.length === 0) parts.push(`<p>${e(t('report.notCheckedNone'))}</p>`);
  if (report.unreadSources.length > 0) parts.push(`<p>${e(t('notChecked.sourcesHeading', { sources: report.unreadSources.join(', ') }))}</p>`);
  if (report.notChecked.length > 0) parts.push(`<ul>${report.notChecked.map((n) => `<li>${e(n.text)}</li>`).join('')}</ul>`);
  for (const m of report.manualChecks) parts.push(`<p>${e(m)}</p>`);
  parts.push('</section>');

  const listSection = (id: string, title: string, items: string[]): void => {
    parts.push(`<section aria-labelledby="${id}"><h2 id="${id}">${e(title)}</h2><ul>${items.map((i) => `<li>${e(i)}</li>`).join('')}</ul></section>`);
  };
  listSection('after-h', t('report.afterHeading'), report.after);
  listSection('about-h', t('report.aboutHeading'), report.about);
  listSection('limits-h', t('report.limitsHeading'), report.limits);

  parts.push(`</main>
<footer><p>${e(report.indicators.attribution)}</p><p>${e(`${t('app.name')} ${report.tool.version}`)}</p></footer>
</body>
</html>
`);
  return parts.join('\n');
}

export function renderJson(report: Report): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
