import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasMessage, tk } from '../../src/i18n/index.ts';
import { APP_FACTS, DEVICE_FACTS, type AppFact, type DeviceFact } from '../../src/model/types.ts';
import { evalCond, factsOf } from '../../src/rules/cond.ts';
import { runRules } from '../../src/rules/engine.ts';
import { ALL_RULES, APP_RULES, DEVICE_RULES } from '../../src/rules/rules.ts';
import { SEVERITIES, type Cond } from '../../src/rules/types.ts';
import { modelWith } from '../helpers.ts';

type AF = Partial<Record<AppFact, boolean | undefined>>;
type DF = Partial<Record<DeviceFact, boolean | undefined>>;

const SIDELOADED: AF = { system: false, nonStore: true, notInstalledForMainUser: false };
const FROM_STORE: AF = { system: false, nonStore: false, notInstalledForMainUser: false };
const BUILT_IN: AF = { system: true, nonStore: false, notInstalledForMainUser: false };
const MANY: AF = { accessibility: true, notificationListener: true, smsAccess: true, microphone: true, backgroundLocation: true };

/** For each app rule: facts that must trigger it, and close variants that must not. */
const APP_CASES: Record<string, { yes: AF; no: AF[] }> = {
  'ioc.stalkerware-package': { yes: { ...SIDELOADED, indicatorStalkerware: true }, no: [{ ...SIDELOADED, indicatorStalkerware: false }, { ...BUILT_IN, indicatorStalkerware: true }] },
  'ioc.stalkerware-package-system': { yes: { ...BUILT_IN, indicatorStalkerware: true }, no: [{ ...SIDELOADED, indicatorStalkerware: true }] },
  'ioc.watchware-package': { yes: { ...FROM_STORE, indicatorWatchware: true, indicatorStalkerware: false }, no: [{ ...FROM_STORE, indicatorWatchware: true, indicatorStalkerware: true }] },
  'ioc.stalkerware-apk-hash': { yes: { ...SIDELOADED, indicatorSample: true }, no: [{ ...SIDELOADED, indicatorSample: false }] },
  'app.monitoring-combo': {
    yes: { ...SIDELOADED, ...MANY },
    no: [
      { ...FROM_STORE, ...MANY },
      // Many ordinary permissions but none of the strong access types: not enough.
      { ...SIDELOADED, accessibility: false, notificationListener: false, deviceAdmin: false, smsAccess: true, microphone: true, camera: true, backgroundLocation: true, callLogAccess: true },
    ],
  },
  'app.monitoring-combo-store': { yes: { ...FROM_STORE, ...MANY }, no: [{ ...SIDELOADED, ...MANY }, { ...BUILT_IN, ...MANY }] },
  'app.accessibility-nonstore': { yes: { ...SIDELOADED, accessibility: true }, no: [{ ...FROM_STORE, accessibility: true }, { ...SIDELOADED, accessibility: false }] },
  'app.accessibility-store': { yes: { ...FROM_STORE, accessibility: true }, no: [{ ...BUILT_IN, accessibility: true }, { ...SIDELOADED, accessibility: true }] },
  'app.notification-listener-nonstore': { yes: { ...SIDELOADED, notificationListener: true }, no: [{ ...FROM_STORE, notificationListener: true }] },
  'app.notification-listener-store': { yes: { ...FROM_STORE, notificationListener: true }, no: [{ ...BUILT_IN, notificationListener: true }] },
  'app.device-admin-nonstore': { yes: { ...SIDELOADED, deviceAdmin: true }, no: [{ ...FROM_STORE, deviceAdmin: true }] },
  'app.device-manager': { yes: { ...FROM_STORE, deviceManager: true }, no: [{ ...BUILT_IN, deviceManager: true }, { ...SIDELOADED, deviceManager: true }] },
  'app.device-manager-nonstore': { yes: { ...SIDELOADED, deviceManager: true }, no: [{ ...FROM_STORE, deviceManager: true }] },
  'app.sms-role-nonstore': { yes: { ...SIDELOADED, smsRole: true }, no: [{ ...FROM_STORE, smsRole: true }] },
  'app.dialer-role-nonstore': { yes: { ...SIDELOADED, dialerRole: true }, no: [{ ...BUILT_IN, dialerRole: true }] },
  'app.assistant-role-nonstore': { yes: { ...SIDELOADED, assistantRole: true }, no: [{ ...FROM_STORE, assistantRole: true }] },
  'app.keyboard-nonstore': { yes: { ...SIDELOADED, keyboard: true }, no: [{ ...BUILT_IN, keyboard: true }] },
  'app.usage-access-nonstore': { yes: { ...SIDELOADED, usageAccess: true }, no: [{ ...FROM_STORE, usageAccess: true }] },
  'app.can-install-apps-nonstore': { yes: { ...SIDELOADED, canInstallPackages: true }, no: [{ ...SIDELOADED, canInstallPackages: false, requestsInstallPackages: true }] },
  'app.can-install-apps-store': { yes: { ...FROM_STORE, canInstallPackages: true }, no: [{ ...BUILT_IN, canInstallPackages: true }] },
  'app.sideloaded': { yes: { ...SIDELOADED }, no: [{ ...FROM_STORE }, { ...BUILT_IN }, { ...SIDELOADED, notInstalledForMainUser: true }] },
  'app.installed-by-adb': { yes: { ...SIDELOADED, installedByAdb: true }, no: [{ ...SIDELOADED, installedByAdb: false }] },
  'app.hidden-icon-nonstore': { yes: { ...SIDELOADED, noLauncherIcon: true }, no: [{ ...FROM_STORE, noLauncherIcon: true }] },
  'app.recent-nonstore': { yes: { ...SIDELOADED, recentlyInstalled: true }, no: [{ ...FROM_STORE, recentlyInstalled: true }] },
  'app.battery-exempt-nonstore': { yes: { ...SIDELOADED, batteryExempt: true }, no: [{ ...FROM_STORE, batteryExempt: true }] },
  'fraud.overlay-accessibility-sms': {
    yes: { ...SIDELOADED, accessibility: true, overlay: true, smsAccess: true },
    no: [{ ...FROM_STORE, accessibility: true, overlay: true, smsAccess: true }, { ...SIDELOADED, accessibility: true, overlay: false, smsAccess: true }],
  },
  'fraud.nfc-card-emulation-nonstore': { yes: { ...SIDELOADED, nfcHce: true }, no: [{ ...FROM_STORE, nfcHce: true }] },
  'fraud.nfc-access-nonstore': { yes: { ...SIDELOADED, nfcPermission: true, nfcHce: false }, no: [{ ...SIDELOADED, nfcPermission: true, nfcHce: true }] },
};

const DEVICE_CASES: Record<string, { yes: DF; no: DF[] }> = {
  'device.play-protect-off': { yes: { playProtectOff: true }, no: [{ playProtectOff: false }] },
  'device.adb-install-verification-off': { yes: { adbInstallVerifyOff: true }, no: [{ adbInstallVerifyOff: false }] },
  'device.unknown-sources-legacy': { yes: { unknownSourcesLegacy: true }, no: [{ unknownSourcesLegacy: false }] },
  'device.wireless-debugging-on': { yes: { wirelessDebuggingOn: true }, no: [{ wirelessDebuggingOn: false }] },
  'device.user-ca-certs': { yes: { userCaCerts: true, userCaPlusVpn: false }, no: [{ userCaCerts: true, userCaPlusVpn: true }, { userCaCerts: false }] },
  'device.user-ca-plus-vpn': { yes: { userCaPlusVpn: true }, no: [{ userCaPlusVpn: false }] },
  'device.global-proxy': { yes: { globalProxy: true }, no: [{ globalProxy: false }] },
  'device.always-on-vpn-nonstore': { yes: { alwaysOnVpnNonStore: true }, no: [{ alwaysOnVpnNonStore: false }] },
  'device.always-on-vpn-store': { yes: { alwaysOnVpnStore: true }, no: [{ alwaysOnVpnStore: false }] },
  'device.vpn-active': { yes: { vpnActive: true, alwaysOnVpn: false }, no: [{ vpnActive: true, alwaysOnVpn: true }] },
  'device.private-dns-custom': { yes: { privateDnsCustom: true }, no: [{ privateDnsCustom: false }] },
  'device.patch-old': { yes: { patchOld: true }, no: [{ patchOld: false }] },
  'device.patch-very-old': { yes: { patchVeryOld: true }, no: [{ patchVeryOld: false }] },
  'device.android-unsupported': { yes: { androidUnsupported: true }, no: [{ androidUnsupported: false }] },
  'device.root-signs': { yes: { rootSigns: true }, no: [{ rootSigns: false }] },
  'device.bootloader-unlocked': { yes: { bootloaderUnlocked: true }, no: [{ bootloaderUnlocked: false }] },
  'device.advanced-protection-off': { yes: { aapmOff: true }, no: [{ aapmOff: false }] },
  'device.play-protect-on': { yes: { playProtectOn: true }, no: [{ playProtectOn: false }] },
  'device.patch-recent': { yes: { patchRecent: true }, no: [{ patchRecent: false }] },
  'device.advanced-protection-on': { yes: { aapmOn: true }, no: [{ aapmOn: false }] },
};

function fires(ruleId: string, app: AF, device: DF = {}): boolean {
  const rule = ALL_RULES.find((r) => r.id === ruleId);
  assert.ok(rule, ruleId);
  return runRules(modelWith(app, device), [rule]).findings.length > 0;
}

describe('rule catalogue', () => {
  it('has unique ids, valid severities, and every fact it uses exists', () => {
    const ids = ALL_RULES.map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const r of ALL_RULES) {
      assert.ok((SEVERITIES as readonly string[]).includes(r.severity), r.id);
      const known: readonly string[] = r.scope === 'app' ? APP_FACTS : DEVICE_FACTS;
      for (const f of factsOf(r.when as Cond<string>)) assert.ok(known.includes(f), `${r.id} uses unknown fact ${f}`);
    }
  });

  it('every rule has a title, what, why and next message', () => {
    for (const r of ALL_RULES) for (const part of ['title', 'what', 'why', 'next']) assert.ok(hasMessage(`rule.${r.id}.${part}`), `rule.${r.id}.${part}`);
  });

  it('heuristic rules never call an app spyware, stalkerware or malware', () => {
    for (const r of ALL_RULES.filter((x) => x.confidence === 'heuristic')) {
      const claim = `${tk(`rule.${r.id}.title`)} ${tk(`rule.${r.id}.what`, { days: 30 })}`.toLowerCase();
      for (const word of ['spyware', 'stalkerware', 'malware', 'trojan', 'virus']) assert.ok(!claim.includes(word), `${r.id}: "${word}"`);
    }
  });

  it('only indicator matches are critical', () => {
    for (const r of ALL_RULES.filter((x) => x.severity === 'critical')) assert.equal(r.confidence, 'indicator', r.id);
  });

  it('every rule has a test case below', () => {
    for (const r of APP_RULES) assert.ok(APP_CASES[r.id], `missing case for ${r.id}`);
    for (const r of DEVICE_RULES) assert.ok(DEVICE_CASES[r.id], `missing case for ${r.id}`);
  });
});

describe('app rules', () => {
  for (const [id, c] of Object.entries(APP_CASES)) {
    it(`${id} fires only when it should`, () => {
      assert.equal(fires(id, c.yes), true, 'positive case');
      for (const n of c.no) assert.equal(fires(id, n), false, `negative case ${JSON.stringify(n)}`);
    });
  }
});

describe('device rules', () => {
  for (const [id, c] of Object.entries(DEVICE_CASES)) {
    it(`${id} fires only when it should`, () => {
      assert.equal(fires(id, {}, c.yes), true, 'positive case');
      for (const n of c.no) assert.equal(fires(id, {}, n), false, `negative case ${JSON.stringify(n)}`);
    });
  }
});

describe('engine safety', () => {
  it('reports missing data as "could not check", never as clean', () => {
    const rule = ALL_RULES.find((r) => r.id === 'app.accessibility-nonstore');
    assert.ok(rule);
    const r = runRules(modelWith({ ...SIDELOADED, accessibility: true }, {}, { settings: 'missing' }), [rule]);
    assert.equal(r.findings.length, 0);
    assert.deepEqual(r.notChecked, [{ ruleId: 'app.accessibility-nonstore', reason: 'missing-data', sources: ['settings'] }]);
  });

  it('reports undecidable facts as partly checked', () => {
    const rule = ALL_RULES.find((r) => r.id === 'app.accessibility-nonstore');
    assert.ok(rule);
    const r = runRules(modelWith({ ...SIDELOADED, accessibility: undefined }), [rule]);
    assert.equal(r.notChecked[0]?.reason, 'partial-data');
  });

  it('marks --deep checks as not requested rather than missing', () => {
    const rule = ALL_RULES.find((r) => r.id === 'ioc.stalkerware-apk-hash');
    assert.ok(rule);
    const r = runRules(modelWith({}, {}, { apkHashes: 'not-requested' }), [rule]);
    assert.equal(r.notChecked[0]?.reason, 'not-requested');
  });
});

describe('three-valued conditions', () => {
  const f = (v: Record<string, boolean | undefined>) => (k: string) => v[k];
  it('all / any / not follow Kleene logic', () => {
    assert.equal(evalCond({ all: ['a', 'b'] }, f({ a: true, b: undefined })), undefined);
    assert.equal(evalCond({ all: ['a', 'b'] }, f({ a: false, b: undefined })), false);
    assert.equal(evalCond({ any: ['a', 'b'] }, f({ a: true, b: undefined })), true);
    assert.equal(evalCond({ any: ['a', 'b'] }, f({ a: false, b: undefined })), undefined);
    assert.equal(evalCond({ not: 'a' }, f({ a: undefined })), undefined);
    assert.equal(evalCond({ not: 'a' }, f({ a: false })), true);
  });

  it('atLeast counts true facts and knows when unknowns could still change the answer', () => {
    assert.equal(evalCond({ atLeast: 2, of: ['a', 'b', 'c'] }, f({ a: true, b: true })), true);
    assert.equal(evalCond({ atLeast: 2, of: ['a', 'b', 'c'] }, f({ a: true, b: false, c: false })), false);
    assert.equal(evalCond({ atLeast: 2, of: ['a', 'b', 'c'] }, f({ a: true, b: false, c: undefined })), undefined);
  });
});
