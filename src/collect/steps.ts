import { APPOPS_QUERIED, LAUNCHER_QUERY } from '../adb/policy.ts';
import type { MessageKey } from '../i18n/index.ts';

// The complete list of read-only things `collect` and `scan` read from a
// phone. docs/collection.md explains each one in plain language. Each step
// writes its raw output to one file in the snapshot folder.

export interface CollectStep {
  id: string;
  file: string;
  args: readonly string[];
  timeoutMs: number;
  maxBytes: number;
  labelKey: MessageKey;
  /** Android version (SDK level) the command first appeared in, if known. */
  minSdk?: number;
}

const MB = 1024 * 1024;
const QUICK = 30_000;

export const STEP_IDS = {
  timeEpoch: 'device_time_epoch',
  timeLocal: 'device_time_local',
  getprop: 'getprop',
  pmPaths: 'pm_list_packages_f',
  pmInstallers: 'pm_list_packages_i',
  pmSystem: 'pm_list_packages_s',
  pmThirdParty: 'pm_list_packages_3',
  pmDisabled: 'pm_list_packages_d',
  dumpsysPackage: 'dumpsys_package',
  launcher: 'launcher_activities',
  devicePolicy: 'dumpsys_device_policy',
  role: 'dumpsys_role',
  deviceIdle: 'deviceidle_whitelist',
  settings: 'settings',
  userCaCerts: 'user_ca_certs',
  netInterfaces: 'net_interfaces',
  vpn: 'dumpsys_vpn_management',
  services: 'service_list',
  su: 'which_su',
  apkHashes: 'deep_apk_sha256',
} as const;

export function appopsStepId(op: string): string {
  return `appops_${op.toLowerCase()}`;
}

export const COLLECT_STEPS: readonly CollectStep[] = [
  { id: STEP_IDS.timeEpoch, file: 'device_time_epoch.txt', args: ['date', '+%s'], timeoutMs: QUICK, maxBytes: MB, labelKey: 'collect.step.time' },
  { id: STEP_IDS.timeLocal, file: 'device_time_local.txt', args: ['date', '+%Y-%m-%dT%H:%M:%S%z'], timeoutMs: QUICK, maxBytes: MB, labelKey: 'collect.step.time' },
  { id: STEP_IDS.getprop, file: 'getprop.txt', args: ['getprop'], timeoutMs: QUICK, maxBytes: 4 * MB, labelKey: 'collect.step.getprop' },
  { id: STEP_IDS.pmPaths, file: 'pm_list_packages_f.txt', args: ['pm', 'list', 'packages', '-f'], timeoutMs: 60_000, maxBytes: 8 * MB, labelKey: 'collect.step.packages' },
  { id: STEP_IDS.pmInstallers, file: 'pm_list_packages_i.txt', args: ['pm', 'list', 'packages', '-i'], timeoutMs: 60_000, maxBytes: 8 * MB, labelKey: 'collect.step.packages' },
  { id: STEP_IDS.pmSystem, file: 'pm_list_packages_s.txt', args: ['pm', 'list', 'packages', '-s'], timeoutMs: 60_000, maxBytes: 8 * MB, labelKey: 'collect.step.packages' },
  { id: STEP_IDS.pmThirdParty, file: 'pm_list_packages_3.txt', args: ['pm', 'list', 'packages', '-3'], timeoutMs: 60_000, maxBytes: 8 * MB, labelKey: 'collect.step.packages' },
  { id: STEP_IDS.pmDisabled, file: 'pm_list_packages_d.txt', args: ['pm', 'list', 'packages', '-d'], timeoutMs: 60_000, maxBytes: 8 * MB, labelKey: 'collect.step.packages' },
  { id: STEP_IDS.dumpsysPackage, file: 'dumpsys_package.txt', args: ['dumpsys', 'package'], timeoutMs: 240_000, maxBytes: 160 * MB, labelKey: 'collect.step.dumpsysPackage' },
  { id: STEP_IDS.launcher, file: 'launcher_activities.txt', args: LAUNCHER_QUERY, timeoutMs: 60_000, maxBytes: 16 * MB, labelKey: 'collect.step.launcher', minSdk: 24 },
  { id: STEP_IDS.devicePolicy, file: 'dumpsys_device_policy.txt', args: ['dumpsys', 'device_policy'], timeoutMs: 60_000, maxBytes: 8 * MB, labelKey: 'collect.step.devicePolicy' },
  { id: STEP_IDS.role, file: 'dumpsys_role.txt', args: ['dumpsys', 'role'], timeoutMs: 60_000, maxBytes: 4 * MB, labelKey: 'collect.step.roles', minSdk: 29 },
  { id: STEP_IDS.deviceIdle, file: 'deviceidle_whitelist.txt', args: ['dumpsys', 'deviceidle', 'whitelist'], timeoutMs: QUICK, maxBytes: 4 * MB, labelKey: 'collect.step.battery', minSdk: 23 },
  ...APPOPS_QUERIED.map(
    (op): CollectStep => ({
      id: appopsStepId(op),
      file: `${appopsStepId(op)}.txt`,
      args: ['appops', 'query-op', '--user', '0', op, 'allow'],
      timeoutMs: QUICK,
      maxBytes: 4 * MB,
      labelKey: 'collect.step.appops',
      minSdk: 26,
    }),
  ),
  { id: STEP_IDS.userCaCerts, file: 'user_ca_certs.txt', args: ['ls', '/data/misc/user/0/cacerts-added'], timeoutMs: QUICK, maxBytes: MB, labelKey: 'collect.step.certs' },
  { id: STEP_IDS.netInterfaces, file: 'net_interfaces.txt', args: ['ls', '/sys/class/net'], timeoutMs: QUICK, maxBytes: MB, labelKey: 'collect.step.network' },
  { id: STEP_IDS.vpn, file: 'dumpsys_vpn_management.txt', args: ['dumpsys', 'vpn_management'], timeoutMs: QUICK, maxBytes: 4 * MB, labelKey: 'collect.step.network', minSdk: 31 },
  { id: STEP_IDS.services, file: 'service_list.txt', args: ['service', 'list'], timeoutMs: QUICK, maxBytes: 4 * MB, labelKey: 'collect.step.services' },
  { id: STEP_IDS.su, file: 'which_su.txt', args: ['which', 'su'], timeoutMs: QUICK, maxBytes: MB, labelKey: 'collect.step.root' },
];

/** The settings step is made of many `settings get` calls written to one file. */
export const SETTINGS_STEP = { id: STEP_IDS.settings, file: 'settings.txt', labelKey: 'collect.step.settings' as MessageKey };

/** --deep: SHA-256 of installed app files, computed on the phone. */
export const APK_HASH_STEP = { id: STEP_IDS.apkHashes, file: 'deep_apk_sha256.txt', labelKey: 'collect.step.hashes' as MessageKey };

/** Every file name a snapshot may contain (used to read snapshots safely). */
export function knownSnapshotFiles(): Map<string, string> {
  const map = new Map<string, string>();
  for (const s of COLLECT_STEPS) map.set(s.id, s.file);
  map.set(SETTINGS_STEP.id, SETTINGS_STEP.file);
  map.set(APK_HASH_STEP.id, APK_HASH_STEP.file);
  return map;
}
