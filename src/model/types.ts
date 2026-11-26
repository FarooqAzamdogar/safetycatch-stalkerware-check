import type { IndicatorApp, IndicatorSample } from '../iocs/indicators.ts';

// The device model is what rules look at: a normalised, version-independent
// view built from whichever raw outputs were available. Every fact is
// true / false / undefined, where undefined means "we could not tell".

export const SOURCE_IDS = [
  'deviceTime',
  'getprop',
  'packages',
  'dumpsysPackage',
  'launcher',
  'devicePolicy',
  'roles',
  'deviceIdle',
  'appops',
  'settings',
  'userCaCerts',
  'network',
  'vpn',
  'services',
  'su',
  'apkHashes',
] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

export type SourceStatus = 'ok' | 'partial' | 'missing' | 'denied' | 'unsupported' | 'error' | 'not-requested';

export interface SourceState {
  status: SourceStatus;
  detail?: string;
}

export const APP_FACTS = [
  'system',
  'nonStore',
  'installedByAdb',
  'notInstalledForMainUser',
  'indicatorStalkerware',
  'indicatorWatchware',
  'indicatorSample',
  'accessibility',
  'notificationListener',
  'deviceAdmin',
  'deviceManager',
  'smsRole',
  'dialerRole',
  'assistantRole',
  'keyboard',
  'overlay',
  'smsAccess',
  'callLogAccess',
  'backgroundLocation',
  'camera',
  'microphone',
  'requestsInstallPackages',
  'canInstallPackages',
  'usageAccess',
  'allFilesAccess',
  'nfcHce',
  'nfcPermission',
  'noLauncherIcon',
  'recentlyInstalled',
  'batteryExempt',
  'alwaysOnVpnApp',
] as const;
export type AppFact = (typeof APP_FACTS)[number];

export const DEVICE_FACTS = [
  'playProtectOff',
  'playProtectOn',
  'adbInstallVerifyOff',
  'unknownSourcesLegacy',
  'devOptionsOn',
  'wirelessDebuggingOn',
  'userCaCerts',
  'userCaPlusVpn',
  'globalProxy',
  'privateDnsCustom',
  'vpnActive',
  'alwaysOnVpn',
  'alwaysOnVpnNonStore',
  'alwaysOnVpnStore',
  'patchRecent',
  'patchOld',
  'patchVeryOld',
  'androidUnsupported',
  'aapmAvailable',
  'aapmOn',
  'aapmOff',
  'rootSigns',
  'bootloaderUnlocked',
] as const;
export type DeviceFact = (typeof DEVICE_FACTS)[number];

export type InstallSource = 'system' | 'play' | 'oem-store' | 'other-store' | 'package-installer' | 'adb' | 'other-app' | 'unknown';

export interface AppDetails {
  accessibilityServices: string[];
  notificationListeners: string[];
  deviceAdmins: string[];
  hceServices: string[];
  roles: string[];
  keyboard?: string;
  grantedSensitive: string[];
}

export interface AppModel {
  pkg: string;
  system: boolean | undefined;
  updatedSystem: boolean;
  installer: string | null | undefined;
  initiatingInstaller: string | null | undefined;
  installSource: InstallSource;
  installerName?: string;
  apkPath?: string;
  firstInstallTime?: string;
  installAgeDays?: number;
  versionName?: string;
  targetSdk?: number;
  disabled: boolean;
  dataTruncated: boolean;
  indicatorMatches: IndicatorApp[];
  sampleMatch?: IndicatorSample;
  apkSha256?: string;
  details: AppDetails;
  facts: Partial<Record<AppFact, boolean | undefined>>;
}

export interface DeviceInfo {
  manufacturer?: string;
  brand?: string;
  model?: string;
  androidVersion?: string;
  sdk?: number;
  securityPatch?: string;
  patchAgeDays?: number;
  buildFingerprint?: string;
  buildType?: string;
  deviceTimeLocal?: string;
}

export interface DeviceDetails {
  userCaFiles: string[];
  proxy?: string;
  privateDns?: string;
  vpnInterfaces: string[];
  vpnApp?: string;
  alwaysOnVpnApp?: string;
  alwaysOnVpnLockdown?: boolean;
  suPaths: string[];
  rootApps: string[];
  bootSignals: string[];
  intrusionLoggingService: boolean;
  playProtectValues: string[];
}

export interface DeviceModel {
  info: DeviceInfo;
  sources: Map<SourceId, SourceState>;
  apps: Map<string, AppModel>;
  facts: Partial<Record<DeviceFact, boolean | undefined>>;
  details: DeviceDetails;
  /** Reference "now" used for ages (phone clock if known). */
  nowMs: number;
  nowSource: 'phone' | 'snapshot' | 'computer';
  recentDays: number;
}
