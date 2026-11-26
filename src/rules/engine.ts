import type { DeviceModel, SourceId } from '../model/types.ts';
import { evalCond } from './cond.ts';
import { appEvidence, deviceEvidence } from './evidence.ts';
import { ALL_RULES } from './rules.ts';
import type { Finding, NotChecked, Rule } from './types.ts';

export interface EngineResult {
  findings: Finding[];
  notChecked: NotChecked[];
  rulesRun: number;
}

export function sourceAvailable(model: DeviceModel, id: SourceId): boolean {
  const s = model.sources.get(id)?.status;
  return s === 'ok' || s === 'partial';
}

/**
 * Run every rule against the model. A rule whose data is missing is reported
 * as "could not check"; a rule that cannot decide for some apps (data cut
 * off) is reported as "partly checked". Errors never turn into "safe".
 */
export function runRules(model: DeviceModel, rules: readonly Rule[] = ALL_RULES): EngineResult {
  const findings: Finding[] = [];
  const notChecked: NotChecked[] = [];
  let rulesRun = 0;
  for (const rule of rules) {
    const missing = rule.needs.filter((s) => !sourceAvailable(model, s));
    if (missing.length > 0) {
      const notRequested = missing.every((s) => model.sources.get(s)?.status === 'not-requested');
      notChecked.push({ ruleId: rule.id, reason: notRequested ? 'not-requested' : 'missing-data', sources: missing });
      continue;
    }
    rulesRun++;
    try {
      if (rule.scope === 'app') {
        let unknown = 0;
        for (const app of model.apps.values()) {
          const v = evalCond(rule.when, (f) => app.facts[f]);
          if (v === true) {
            findings.push({
              ruleId: rule.id,
              scope: 'app',
              category: rule.category,
              severity: rule.severity,
              confidence: rule.confidence,
              pkg: app.pkg,
              evidence: appEvidence(app, rule.evidence),
            });
          } else if (v === undefined) {
            unknown++;
          }
        }
        if (unknown > 0) notChecked.push({ ruleId: rule.id, reason: 'partial-data', sources: rule.needs.filter((s) => model.sources.get(s)?.status === 'partial') });
      } else {
        const v = evalCond(rule.when, (f) => model.facts[f]);
        if (v === true) {
          findings.push({
            ruleId: rule.id,
            scope: 'device',
            category: rule.category,
            severity: rule.severity,
            confidence: rule.confidence,
            evidence: deviceEvidence(model, rule.evidence),
          });
        } else if (v === undefined) {
          notChecked.push({ ruleId: rule.id, reason: 'partial-data', sources: rule.needs.filter((s) => model.sources.get(s)?.status === 'partial') });
        }
      }
    } catch {
      notChecked.push({ ruleId: rule.id, reason: 'error', sources: [] });
    }
  }
  return { findings, notChecked, rulesRun };
}
