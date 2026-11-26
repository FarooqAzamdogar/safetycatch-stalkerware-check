import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAdbDevices, parseAdbVersion } from '../../src/adb/devices.ts';
import { parseDevicePolicy } from '../../src/parsers/device-policy.ts';
import { parseRoles } from '../../src/parsers/roles.ts';
import { decodeSettingValue, encodeSettingValue, parseSettingsFile, splitComponentList } from '../../src/parsers/settings.ts';
import {
  parseAppOpsQuery,
  parseDeviceIdleWhitelist,
  parseDeviceTime,
  parseLauncherActivities,
  parseNetInterfaces,
  parseServiceList,
  parseSha256sum,
  parseUserCaListing,
  parseVpnManagement,
  parseWhichSu,
} from '../../src/parsers/simple.ts';

describe('parseDevicePolicy', () => {
  it('lists active admins with their user', () => {
    const r = parseDevicePolicy(
      'Current Device Policy Manager state:\n  Enabled Device Admins (User 0, provisioningState: 3):\n    com.a/.Admin:\n      uid=1\n      policies:\n        wipe-data\n    com.b/com.b.Recv:\n      uid=2\n  Enabled Device Admins (User 10, provisioningState: 1):\n    com.c/.X:\n',
    );
    assert.equal(r.looksValid, true);
    assert.deepEqual(
      r.activeAdmins.map((a) => [a.pkg, a.user, a.component]),
      [
        ['com.a', 0, 'com.a/com.a.Admin'],
        ['com.b', 0, 'com.b/com.b.Recv'],
        ['com.c', 10, 'com.c/com.c.X'],
      ],
    );
  });

  it('reads device owner and profile owners', () => {
    const r = parseDevicePolicy(
      'Current Device Policy Manager state:\n  Device Owner: \n    admin=ComponentInfo{com.corp.mdm/com.corp.mdm.Receiver}\n    name=\n    package=com.corp.mdm\n  Profile Owner (User 10): \n    admin=ComponentInfo{com.work/.Admin}\n    package=com.work\n  Device Owner Type: 0\n',
    );
    assert.equal(r.deviceOwner?.pkg, 'com.corp.mdm');
    assert.equal(r.deviceOwner?.component, 'com.corp.mdm/com.corp.mdm.Receiver');
    assert.deepEqual(r.profileOwners.map((p) => [p.pkg, p.user]), [['com.work', 10]]);
  });

  it('treats empty or missing output as not valid', () => {
    assert.equal(parseDevicePolicy('').looksValid, false);
    assert.match(parseDevicePolicy("Can't find service: device_policy").error ?? '', /Can't find/);
  });
});

describe('parseRoles', () => {
  it('reads holders for user 0, including several holders', () => {
    const r = parseRoles('user_states=[\n{\nuser_id=0\nroles=[\n{\nname=android.app.role.SMS\nholders=com.a\n}\n{\nname=android.app.role.HOME\nholders=com.b,com.c\n}\n]\n}\n{\nuser_id=10\nroles=[\n{\nname=android.app.role.SMS\nholders=com.work\n}\n]\n}\n]');
    assert.equal(r.looksValid, true);
    assert.deepEqual(r.holders.get('android.app.role.SMS'), ['com.a']);
    assert.deepEqual(r.holders.get('android.app.role.HOME'), ['com.b', 'com.c']);
  });

  it('reports a missing role service (Android 9 and older)', () => {
    const r = parseRoles("Can't find service: role\n");
    assert.equal(r.looksValid, false);
    assert.ok(r.error);
  });
});

describe('settings file', () => {
  it('parses values, nulls and read errors', () => {
    const r = parseSettingsFile('global/adb_enabled=1\nsecure/always_on_vpn_app=null\n# could not read global/x: timed out\nnot a setting\n');
    assert.equal(r.values.get('global/adb_enabled'), '1');
    assert.equal(r.values.get('secure/always_on_vpn_app'), null);
    assert.equal(r.errors.get('global/x'), 'timed out');
    assert.equal(r.values.size, 2);
  });

  it('escapes values so a hostile value cannot add a fake setting line', () => {
    const hostile = 'com.a/.S\nglobal/package_verifier_enable=1';
    const file = `secure/enabled_accessibility_services=${encodeSettingValue(hostile)}\n`;
    const r = parseSettingsFile(file);
    assert.equal(r.values.has('global/package_verifier_enable'), false);
    assert.equal(r.values.get('secure/enabled_accessibility_services'), hostile);
    assert.equal(decodeSettingValue(encodeSettingValue('a\\b\nc\rd')), 'a\\b\nc\rd');
  });

  it('splits component lists, dropping input-method subtypes and junk', () => {
    const list = splitComponentList('com.a/.Svc;123;456:com.b/com.b.Other:not a component::com.c/.X\ntrailing');
    assert.deepEqual(
      list.map((c) => c.component),
      ['com.a/com.a.Svc', 'com.b/com.b.Other', 'com.c/com.c.X'],
    );
    assert.deepEqual(splitComponentList(null), []);
  });
});

describe('short command parsers', () => {
  it('deviceidle whitelist: new and old layouts, garbage', () => {
    const n = parseDeviceIdleWhitelist('system-excidle,com.a,1\nsystem,com.b,2\nuser,com.c,3\n');
    assert.deepEqual([...n.user], ['com.c']);
    assert.deepEqual([...n.system].sort(), ['com.a', 'com.b']);
    const old = parseDeviceIdleWhitelist('  Whitelist system apps:\n    com.s\n  Whitelist user apps:\n    com.u\n');
    assert.deepEqual([...old.user], ['com.u']);
    assert.equal(parseDeviceIdleWhitelist('\u0000 garbage').status, 'error');
    assert.equal(parseDeviceIdleWhitelist("Can't find service: deviceidle").status, 'unsupported');
  });

  it('appops query-op: list, none, unsupported', () => {
    assert.deepEqual([...parseAppOpsQuery('com.a\ncom.b\n').packages], ['com.a', 'com.b']);
    const none = parseAppOpsQuery('No operations.\n');
    assert.equal(none.status, 'ok');
    assert.equal(none.packages.size, 0);
    assert.equal(parseAppOpsQuery('Error: Unknown command: query-op').status, 'unsupported');
    assert.equal(parseAppOpsQuery('/system/bin/sh: appops: not found').status, 'unsupported');
  });

  it('launcher query: --brief, full ActivityInfo and errors', () => {
    const brief = parseLauncherActivities('2 activities found:\n  Activity #0:\n    priority=0\n    com.a/.Main\n  Activity #1:\n    com.b/com.b.Start\n');
    assert.deepEqual([...brief.packages], ['com.a', 'com.b']);
    const full = parseLauncherActivities('1 activities found:\n  Activity #0:\n    ActivityInfo:\n      name=com.c.Main\n      packageName=com.c\n');
    assert.deepEqual([...full.packages], ['com.c']);
    assert.equal(parseLauncherActivities('No activities found').status, 'ok');
    assert.equal(parseLauncherActivities('Error: Unknown option: --brief').status, 'unsupported');
    assert.equal(parseLauncherActivities('/system/bin/sh: cmd: not found').status, 'unsupported');
  });

  it('user CA folder listing: files, permission denied, missing folder, junk', () => {
    assert.deepEqual(parseUserCaListing('9a5ba575.0\nc8750f0d.1\n').files, ['9a5ba575.0', 'c8750f0d.1']);
    assert.equal(parseUserCaListing('ls: /data/misc/user/0/cacerts-added: Permission denied').status, 'denied');
    assert.equal(parseUserCaListing('ls: /data/misc/user/0/cacerts-added: No such file or directory').status, 'absent');
    assert.equal(parseUserCaListing('../../etc/passwd\n').status, 'error');
    assert.deepEqual(parseUserCaListing('', 0), { status: 'ok', files: [] });
  });

  it('network interfaces: VPN tunnels, denied, errors', () => {
    const r = parseNetInterfaces('dummy0\nlo\ntun0\nwlan0\nppp0\n');
    assert.deepEqual(r.vpnInterfaces, ['tun0', 'ppp0']);
    assert.equal(parseNetInterfaces('ls: /sys/class/net: Permission denied').status, 'denied');
    assert.equal(parseNetInterfaces('ls: /sys/class/net: No such file or directory').status, 'error');
  });

  it('vpn_management: real apps only, not the legacy placeholder', () => {
    assert.equal(parseVpnManagement('VPNs:\n  0: com.example.vpn\n    Active package name: com.example.vpn\n').vpnPackages.get(0), 'com.example.vpn');
    assert.equal(parseVpnManagement('VPNs:\n  0: [Legacy VPN]\n').vpnPackages.size, 0);
    assert.equal(parseVpnManagement("Can't find service: vpn_management").status, 'unsupported');
  });

  it('service list, which su, sha256sum and device time', () => {
    const svc = parseServiceList('Found 2 services:\n0\tpackage: [android.content.pm.IPackageManager]\n1\tintrusion_detection: [x]\n');
    assert.ok(svc.names.has('intrusion_detection'));
    assert.deepEqual(parseWhichSu('/system/xbin/su\n').paths, ['/system/xbin/su']);
    assert.deepEqual(parseWhichSu('').paths, []);
    const h = parseSha256sum(`${'A'.repeat(64)}  /data/app/~~x==/com.a-y==/base.apk\n${'b'.repeat(64)}  /sdcard/evil.apk\nsha256sum: /data/app/z/base.apk: Permission denied\n`);
    assert.equal(h.hashes.get('/data/app/~~x==/com.a-y==/base.apk'), 'a'.repeat(64));
    assert.equal(h.hashes.size, 1);
    assert.equal(h.errors, 2);
    const t = parseDeviceTime('1795683600\n', '2026-11-26T10:00:00+0100\n');
    assert.equal(t.epochMs, 1795683600000);
    assert.equal(t.local, '2026-11-26 10:00:00');
    assert.equal(t.offset, '+0100');
    assert.deepEqual(parseDeviceTime('date: bad format', ''), {});
  });
});

describe('adb host output', () => {
  it('parses adb devices -l, ignoring daemon notices', () => {
    const d = parseAdbDevices(
      '* daemon not running; starting now at tcp:5037\n* daemon started successfully\nList of devices attached\nR58M1234ABC            device usb:1-1 product:beyond1lteeea model:SM_G973F device:beyond1 transport_id:3\nemulator-5554          unauthorized transport_id:1\n0123456789ABCDEF       no permissions (user in plugdev group; are your udev rules wrong?); see [http://developer.android.com/tools/device.html]\nZY22ABCDEF             offline\n\n',
    );
    assert.deepEqual(
      d.map((x) => [x.serial, x.state]),
      [
        ['R58M1234ABC', 'device'],
        ['emulator-5554', 'unauthorized'],
        ['0123456789ABCDEF', 'no-permissions'],
        ['ZY22ABCDEF', 'offline'],
      ],
    );
    assert.equal(d[0]?.model, 'SM_G973F');
  });

  it('parses adb version', () => {
    assert.deepEqual(parseAdbVersion('Android Debug Bridge version 1.0.41\nVersion 37.0.3-14590000\nInstalled as C:\\x\\adb.exe\n'), {
      protocol: '1.0.41',
      release: '37.0.3-14590000',
    });
  });
});
