import { t, tk, tn } from '../i18n/index.ts';
import { LINKS, SAFETY_LINKS, type LinkId } from '../i18n/links.ts';
import type { IndicatorSet } from '../iocs/indicators.ts';
import type { IndicatorOrigin } from '../iocs/store.ts';
import type { AppModel, DeviceInfo, DeviceModel, SourceId } from '../model/types.ts';
import { PRODUCT, REPORT_FORMAT } from '../product.ts';
import { installSourceText } from '../rules/evidence.ts';
import { ALL_RULES } from '../rules/rules.ts';
import type { EngineResult } from '../rules/engine.ts';
import { severityRank, type Category, type Finding, type Severity } from '../rules/types.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';

export interface ReportLink {
  id: LinkId;
  label: string;
  url: string;
}

export interface ReportFinding {
  ruleId: string;
  severity: Severity;
  confidence: 'indicator' | 'heuristic';
  category: Category;
  title: string;
  what: string;
  why: string;
  next: string;
  evidence: string[];
  /** Official page with more help, when the rule has one. */
  link?: ReportLink;
}

export interface ReportApp {
  pkg: string;
  severity: Severity;
  installSource: string;
  /** Extra lines shown under the app name: who started the install, when, version. */
  facts: string[];
  findings: ReportFinding[];
}

export interface ReportNotChecked {
  ruleId: string;
  reason: string;
  text: string;
}

export interface Report {
  format: typeof REPORT_FORMAT;
  tool: { name: string; version: string };
  generatedAt: string;
  source: { kind: 'live' | 'snapshot'; path?: string; integrity: string; integrityProblems: string[]; aborted?: string };
  device: DeviceInfo & { label: string };
  overall: Severity | 'none';
  summary: { headline: string; notProof: string; counts: string; warnings: string[] };
  safety: { heading: string; paragraphs: string[]; links: ReportLink[] };
  apps: ReportApp[];
  deviceFindings: ReportFinding[];
  goodSigns: ReportFinding[];
  notChecked: ReportNotChecked[];
  unreadSources: string[];
  manualChecks: string[];
  after: string[];
  about: string[];
  limits: string[];
  indicators: {
    name: string;
    repository: string;
    commit: string | null;
    date: string | null;
    apps: number;
    packages: number;
    license: string;
    attribution: string;
    origin: IndicatorOrigin;
    ageDays?: number;
  };
}

export interface ReportInput {
  model: DeviceModel;
  result: EngineResult;
  snapshot: Snapshot;
  indicators: { set: IndicatorSet; origin: IndicatorOrigin; path: string; ageDays?: number };
  generatedAt: Date;
  deep: boolean;
}

const UNREAD_STATUSES = new Set(['missing', 'denied', 'unsupported', 'error']);
/** Sources whose absence is expected on many phones and should not alarm anyone. */
const QUIET_SOURCES = new Set<SourceId>(['vpn', 'services', 'deviceTime']);

function ruleVars(model: DeviceModel): Record<string, string | number> {
  return { days: model.recentDays };
}

const RULES_BY_ID = new Map(ALL_RULES.map((r) => [r.id, r]));

function toReportFinding(f: Finding, model: DeviceModel): ReportFinding {
  const vars = ruleVars(model);
  const rf: ReportFinding = {
    ruleId: f.ruleId,
    severity: f.severity,
    confidence: f.confidence,
    category: f.category,
    title: tk(`rule.${f.ruleId}.title`, vars),
    what: tk(`rule.${f.ruleId}.what`, vars),
    why: tk(`rule.${f.ruleId}.why`, vars),
    next: tk(`rule.${f.ruleId}.next`, vars),
    evidence: f.evidence,
  };
  const linkId = RULES_BY_ID.get(f.ruleId)?.link;
  if (linkId !== undefined) rf.link = { id: linkId, label: t('report.moreInfo'), url: LINKS[linkId] };
  return rf;
}

function appHeaderFacts(app: AppModel): string[] {
  const facts: string[] = [];
  if (app.initiatingInstaller && app.initiatingInstaller !== app.installer) facts.push(t('evidence.installerStartedBy', { pkg: app.initiatingInstaller }));
  if (app.firstInstallTime !== undefined && app.installAgeDays !== undefined) {
    facts.push(t('evidence.installTime', { time: app.firstInstallTime, days: Math.max(0, app.installAgeDays) }));
  }
  if (app.versionName !== undefined) facts.push(t('evidence.version', { version: app.versionName }));
  return facts;
}

function bySeverityDesc<T extends { severity: Severity }>(a: T, b: T): number {
  return severityRank(b.severity) - severityRank(a.severity);
}

function maxSeverity(items: readonly { severity: Severity }[]): Severity | 'none' {
  let best: Severity | 'none' = 'none';
  for (const i of items) {
    if (i.severity === 'safe') continue;
    if (best === 'none' || severityRank(i.severity) > severityRank(best)) best = i.severity;
  }
  return best;
}

function deviceLabel(info: DeviceInfo): string {
  const parts = [info.manufacturer, info.model].filter((p): p is string => p !== undefined && p.length > 0);
  return parts.length > 0 ? parts.join(' ') : '';
}

export function buildReport(input: ReportInput): Report {
  const { model, result, snapshot } = input;
  // Group app findings by package.
  const byPkg = new Map<string, ReportFinding[]>();
  const deviceFindings: ReportFinding[] = [];
  const goodSigns: ReportFinding[] = [];
  for (const f of result.findings) {
    const rf = toReportFinding(f, model);
    if (f.scope === 'app' && f.pkg !== undefined) {
      byPkg.set(f.pkg, [...(byPkg.get(f.pkg) ?? []), rf]);
    } else if (f.severity === 'safe') {
      goodSigns.push(rf);
    } else {
      deviceFindings.push(rf);
    }
  }
  const apps: ReportApp[] = [];
  for (const [pkg, findings] of byPkg) {
    findings.sort(bySeverityDesc);
    const app = model.apps.get(pkg);
    const sev = maxSeverity(findings);
    apps.push({
      pkg,
      severity: sev === 'none' ? 'safe' : sev,
      installSource: app ? installSourceText(app) : t('install.unknown'),
      facts: app ? appHeaderFacts(app) : [],
      findings,
    });
  }
  apps.sort((a, b) => bySeverityDesc(a, b) || a.pkg.localeCompare(b.pkg));
  deviceFindings.sort(bySeverityDesc);

  const overall = maxSeverity([...apps, ...deviceFindings]);
  const criticalApps = apps.filter((a) => a.findings.some((f) => f.severity === 'critical')).length;

  // Not checked: one line per rule, most important first.
  const seen = new Set<string>();
  const notChecked: ReportNotChecked[] = [];
  for (const n of result.notChecked) {
    if (seen.has(n.ruleId)) continue;
    seen.add(n.ruleId);
    const rule = tk(`rule.${n.ruleId}.title`, ruleVars(model));
    const sources = n.sources.map((s) => tk(`source.${s}`)).join(', ');
    const text =
      n.reason === 'missing-data'
        ? t('notChecked.missing', { rule, sources })
        : n.reason === 'not-requested'
          ? t('notChecked.notRequested', { rule })
          : n.reason === 'partial-data'
            ? t('notChecked.partial', { rule })
            : t('notChecked.error', { rule });
    notChecked.push({ ruleId: n.ruleId, reason: n.reason, text });
  }
  const unreadSources: string[] = [];
  for (const [id, state] of model.sources) {
    if (QUIET_SOURCES.has(id)) continue;
    if (UNREAD_STATUSES.has(state.status)) unreadSources.push(tk(`source.${id}`));
  }
  const manualChecks: string[] = [];
  if (result.notChecked.some((n) => n.ruleId.startsWith('device.user-ca'))) manualChecks.push(t('notChecked.manual.userCaCerts'));

  const headline =
    overall === 'critical'
      ? tn('summary.critical', Math.max(1, criticalApps))
      : overall === 'high'
        ? t('summary.high')
        : overall === 'medium'
          ? t('summary.medium')
          : overall === 'low'
            ? t('summary.low')
            : t('summary.none');
  const warnings: string[] = [];
  if (snapshot.integrity.status === 'modified') warnings.push(t('summary.integrityModified'));
  if (snapshot.manifest?.aborted !== undefined) warnings.push(t('summary.aborted'));

  const set = input.indicators.set;
  const about: string[] = [];
  about.push(
    t('about.iocs', {
      apps: set.source.stats.apps,
      packages: set.source.stats.packages,
      commit: set.source.commit?.slice(0, 12) ?? 'unknown',
      date: (set.source.commitDate ?? set.source.retrievedAt).slice(0, 10),
      license: LINKS.ccBy4,
    }),
  );
  about.push(
    input.indicators.origin === 'pinned'
      ? t('about.iocsOrigin.pinned')
      : input.indicators.origin === 'updated'
        ? t('about.iocsOrigin.updated', { path: input.indicators.path })
        : t('about.iocsOrigin.explicit', { path: input.indicators.path }),
  );
  if (input.indicators.ageDays !== undefined && input.indicators.ageDays > 90) about.push(t('about.iocsOld', { days: input.indicators.ageDays }));
  about.push(t('about.attribution', { repo: LINKS.echap }));
  about.push(
    snapshot.integrity.status === 'modified'
      ? t('about.integrity.modified', { problems: snapshot.integrity.problems.slice(0, 5).join('; ') })
      : t(`about.integrity.${snapshot.integrity.status}`),
  );
  about.push(model.nowSource === 'phone' ? t('about.clock', { time: model.info.deviceTimeLocal ?? new Date(model.nowMs).toISOString() }) : t('about.clockFallback', { source: model.nowSource }));
  about.push(t('about.deep', { state: t(input.deep ? 'about.deep.on' : 'about.deep.off') }));

  const report: Report = {
    format: REPORT_FORMAT,
    tool: { name: PRODUCT.id, version: PRODUCT.version },
    generatedAt: input.generatedAt.toISOString(),
    source: {
      kind: snapshot.origin.kind === 'live' ? 'live' : 'snapshot',
      integrity: snapshot.integrity.status,
      integrityProblems: snapshot.integrity.problems.slice(0, 50),
    },
    device: { ...model.info, label: deviceLabel(model.info) },
    overall,
    summary: {
      headline,
      notProof: t('summary.notProof'),
      counts: t('summary.counts', { apps: apps.length, settings: deviceFindings.length, notChecked: notChecked.filter((n) => n.reason !== 'not-requested').length }),
      warnings,
    },
    safety: {
      heading: t('safety.heading'),
      paragraphs: [
        t('safety.intro'),
        t('safety.alert'),
        t('safety.plan'),
        t('safety.evidence'),
        t('safety.device'),
        t('safety.danger'),
        t('safety.tool'),
        t('safety.notProof'),
      ],
      links: SAFETY_LINKS.map((id) => ({ id, label: tk(`link.${id}`), url: LINKS[id] })),
    },
    apps,
    deviceFindings,
    goodSigns,
    notChecked,
    unreadSources,
    manualChecks,
    after: [t('after.debugging'), t('after.keep'), t('after.share'), t('safety.computer')],
    about,
    limits: [t('limits.list'), t('limits.root'), t('limits.users'), t('limits.names'), t('limits.accounts')],
    indicators: {
      name: set.source.name,
      repository: set.source.repository,
      commit: set.source.commit,
      date: set.source.commitDate ?? set.source.retrievedAt,
      apps: set.source.stats.apps,
      packages: set.source.stats.packages,
      license: set.source.license,
      attribution: set.source.attribution,
      origin: input.indicators.origin,
    },
  };
  if (snapshot.origin.kind === 'directory') report.source.path = snapshot.origin.path;
  if (snapshot.manifest?.aborted !== undefined) report.source.aborted = snapshot.manifest.aborted;
  if (input.indicators.ageDays !== undefined) report.indicators.ageDays = input.indicators.ageDays;
  return report;
}
