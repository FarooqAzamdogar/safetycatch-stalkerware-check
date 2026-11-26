import { t, tk } from '../i18n/index.ts';
import { ROLE_ASSISTANT, ROLE_DIALER, ROLE_SMS } from '../model/build.ts';
import type { AppModel, DeviceModel } from '../model/types.ts';
import { SURVEILLANCE_CAPABILITIES } from './rules.ts';
import type { AppEvidence, DeviceEvidence } from './types.ts';

const ROLE_KEYS: Record<string, 'role.sms' | 'role.dialer' | 'role.assistant'> = {
  [ROLE_SMS]: 'role.sms',
  [ROLE_DIALER]: 'role.dialer',
  [ROLE_ASSISTANT]: 'role.assistant',
};

const MAX_ITEMS = 8;
const MAX_VALUE = 300;

/** Values that come from the phone are capped so one hostile value cannot flood a report. */
function cap(value: string): string {
  return value.length > MAX_VALUE ? `${value.slice(0, MAX_VALUE)}…` : value;
}

function list(items: readonly string[]): string {
  const shown = items.slice(0, MAX_ITEMS).map(cap).join(', ');
  return items.length > MAX_ITEMS ? `${shown}, +${items.length - MAX_ITEMS}` : shown;
}

/** Plain-language name of where an app came from. */
export function installSourceText(app: AppModel): string {
  switch (app.installSource) {
    case 'oem-store':
      return t('install.oem-store', { name: app.installerName ?? '' });
    case 'other-store':
      return t('install.other-store', { name: app.installerName ?? '' });
    case 'other-app':
      return t('install.other-app', { name: app.installerName ?? app.installer ?? '' });
    default:
      return t(`install.${app.installSource}`);
  }
}

export function appEvidence(app: AppModel, kinds: readonly AppEvidence[]): string[] {
  const out: string[] = [];
  for (const kind of kinds) {
    switch (kind) {
      case 'indicator':
        for (const m of app.indicatorMatches) {
          out.push(t('evidence.indicator', { name: m.name, type: t(`indicatorType.${m.type}`) }));
          if (m.aliases.length > 0) out.push(t('evidence.indicatorAliases', { aliases: list(m.aliases) }));
        }
        break;
      case 'sample':
        if (app.sampleMatch) out.push(t('evidence.sample', { name: app.sampleMatch.app }));
        break;
      case 'apkHash':
        if (app.apkSha256 !== undefined) out.push(t('evidence.apkHash', { hash: app.apkSha256 }));
        break;
      case 'installer':
        out.push(t('evidence.installer', { source: installSourceText(app) }));
        if (app.initiatingInstaller && app.initiatingInstaller !== app.installer) out.push(t('evidence.installerStartedBy', { pkg: app.initiatingInstaller }));
        break;
      case 'installTime':
        if (app.firstInstallTime !== undefined && app.installAgeDays !== undefined) {
          out.push(t('evidence.installTime', { time: app.firstInstallTime, days: Math.max(0, app.installAgeDays) }));
        }
        break;
      case 'accessibilityServices':
        for (const c of app.details.accessibilityServices) out.push(t('evidence.accessibility', { component: c }));
        break;
      case 'notificationListeners':
        for (const c of app.details.notificationListeners) out.push(t('evidence.notificationListener', { component: c }));
        break;
      case 'deviceAdmins':
        for (const c of app.details.deviceAdmins) out.push(t('evidence.deviceAdmin', { component: c }));
        break;
      case 'roles':
        for (const r of app.details.roles) {
          const key = ROLE_KEYS[r];
          if (key) out.push(t('evidence.role', { role: t(key) }));
        }
        break;
      case 'keyboard':
        if (app.details.keyboard !== undefined) out.push(t('evidence.keyboard', { component: cap(app.details.keyboard) }));
        break;
      case 'permissions':
        if (app.details.grantedSensitive.length > 0) out.push(t('evidence.permissions', { list: list(app.details.grantedSensitive) }));
        break;
      case 'hceServices':
        for (const c of app.details.hceServices) out.push(t('evidence.hce', { component: c }));
        break;
      case 'capabilities': {
        const caps = SURVEILLANCE_CAPABILITIES.filter((f) => app.facts[f] === true).map((f) => tk(`cap.${f}`));
        if (caps.length > 0) out.push(t('evidence.capabilities', { list: list(caps) }));
        break;
      }
    }
  }
  return [...new Set(out)];
}

export function deviceEvidence(model: DeviceModel, kinds: readonly DeviceEvidence[]): string[] {
  const out: string[] = [];
  const d = model.details;
  for (const kind of kinds) {
    switch (kind) {
      case 'playProtect':
        if (d.playProtectValues.length > 0) out.push(t('evidence.playProtect', { values: d.playProtectValues.join(', ') }));
        break;
      case 'userCaFiles':
        if (d.userCaFiles.length > 0) out.push(t('evidence.userCa', { files: list(d.userCaFiles) }));
        break;
      case 'proxy':
        if (d.proxy !== undefined) out.push(t('evidence.proxy', { proxy: cap(d.proxy) }));
        break;
      case 'privateDns':
        if (d.privateDns !== undefined) out.push(t('evidence.privateDns', { host: cap(d.privateDns) }));
        break;
      case 'vpn':
        if (d.vpnInterfaces.length > 0) out.push(t('evidence.vpnInterfaces', { list: list(d.vpnInterfaces) }));
        if (d.vpnApp !== undefined) out.push(t('evidence.vpnApp', { pkg: d.vpnApp }));
        if (d.alwaysOnVpnApp !== undefined) {
          out.push(t('evidence.alwaysOnVpn', { pkg: d.alwaysOnVpnApp, lockdown: t(d.alwaysOnVpnLockdown ? 'evidence.yes' : 'evidence.no') }));
        }
        break;
      case 'patch':
        if (model.info.securityPatch !== undefined && model.info.patchAgeDays !== undefined) {
          out.push(t('evidence.patch', { patch: model.info.securityPatch, days: model.info.patchAgeDays }));
        }
        break;
      case 'android':
        if (model.info.androidVersion !== undefined || model.info.sdk !== undefined) {
          out.push(t('evidence.android', { version: model.info.androidVersion ?? '?', sdk: model.info.sdk ?? '?' }));
        }
        break;
      case 'root':
        if (d.suPaths.length > 0) out.push(t('evidence.su', { paths: list(d.suPaths) }));
        if (d.rootApps.length > 0) out.push(t('evidence.rootApps', { apps: list(d.rootApps) }));
        if (d.bootSignals.some((s) => s.startsWith('ro.debuggable'))) out.push(t('evidence.boot', { signals: 'ro.debuggable=1' }));
        break;
      case 'boot': {
        const signals = d.bootSignals.filter((s) => !s.startsWith('ro.debuggable'));
        if (signals.length > 0) out.push(t('evidence.boot', { signals: list(signals) }));
        break;
      }
      case 'aapm':
        if (d.intrusionLoggingService) out.push(t('evidence.intrusionLogging'));
        break;
    }
  }
  return [...new Set(out)];
}
