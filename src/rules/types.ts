import type { LinkId } from '../i18n/links.ts';
import type { AppFact, DeviceFact, SourceId } from '../model/types.ts';

export const SEVERITIES = ['safe', 'low', 'medium', 'high', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];

export function severityRank(s: Severity): number {
  return SEVERITIES.indexOf(s);
}

export type Category = 'indicator' | 'app-access' | 'install-source' | 'fraud-signs' | 'device';

/**
 * A tiny condition language over facts. Evaluated with three-valued logic
 * (true / false / unknown) so missing data never turns into a false "safe".
 */
export type Cond<F extends string> = F | { all: readonly Cond<F>[] } | { any: readonly Cond<F>[] } | { not: Cond<F> } | { atLeast: number; of: readonly F[] };

/** Extra details shown under a finding, assembled from the device model. */
export type AppEvidence =
  | 'indicator'
  | 'sample'
  | 'installer'
  | 'installTime'
  | 'accessibilityServices'
  | 'notificationListeners'
  | 'deviceAdmins'
  | 'roles'
  | 'keyboard'
  | 'permissions'
  | 'hceServices'
  | 'capabilities'
  | 'apkHash';

export type DeviceEvidence = 'playProtect' | 'userCaFiles' | 'proxy' | 'privateDns' | 'vpn' | 'patch' | 'android' | 'root' | 'boot' | 'aapm';

interface RuleBase {
  /** Stable id, e.g. "app.accessibility-nonstore". Messages live under rule.<id>.* */
  id: string;
  category: Category;
  severity: Severity;
  /** "indicator" = matched a published list; "heuristic" = a warning sign, not proof. */
  confidence: 'indicator' | 'heuristic';
  /** Data the rule cannot run without. If any is missing, the rule is reported as "could not check". */
  needs: readonly SourceId[];
  /** Optional official page with more help (from the verified link list). */
  link?: LinkId;
}

export interface AppRule extends RuleBase {
  scope: 'app';
  when: Cond<AppFact>;
  evidence: readonly AppEvidence[];
}

export interface DeviceRule extends RuleBase {
  scope: 'device';
  when: Cond<DeviceFact>;
  evidence: readonly DeviceEvidence[];
}

export type Rule = AppRule | DeviceRule;

export interface Finding {
  ruleId: string;
  scope: 'app' | 'device';
  category: Category;
  severity: Severity;
  confidence: 'indicator' | 'heuristic';
  pkg?: string;
  /** Technical details (device data is untrusted; renderers sanitise it). */
  evidence: string[];
}

export interface NotChecked {
  ruleId: string;
  reason: 'missing-data' | 'partial-data' | 'not-requested' | 'error';
  sources: SourceId[];
}
