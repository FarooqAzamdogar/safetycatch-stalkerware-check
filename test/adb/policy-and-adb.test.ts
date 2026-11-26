import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { adbShell, ReadOnlyPolicyError } from '../../src/adb/client.ts';
import { findAdb } from '../../src/adb/find-adb.ts';
import { checkReadOnlyCommand, SETTINGS_KEYS, type SettingsNamespace } from '../../src/adb/policy.ts';
import { COLLECT_STEPS } from '../../src/collect/steps.ts';
import { fakeAdb } from '../helpers.ts';

describe('read-only command policy (the tool must never change the phone)', () => {
  it('allows every command in the collection list', () => {
    for (const step of COLLECT_STEPS) assert.equal(checkReadOnlyCommand(step.args), undefined, step.args.join(' '));
    for (const ns of Object.keys(SETTINGS_KEYS) as SettingsNamespace[]) {
      for (const key of SETTINGS_KEYS[ns]) assert.equal(checkReadOnlyCommand(['settings', 'get', ns, key]), undefined, `${ns}/${key}`);
    }
  });

  it('refuses anything that installs, removes, changes settings or copies personal data', () => {
    const forbidden = [
      ['pm', 'install', '/sdcard/x.apk'],
      ['pm', 'uninstall', 'com.example.spy'],
      ['pm', 'disable-user', 'com.example.spy'],
      ['pm', 'grant', 'com.example', 'android.permission.CAMERA'],
      ['pm', 'clear', 'com.example'],
      ['settings', 'put', 'global', 'package_verifier_enable', '1'],
      ['settings', 'delete', 'secure', 'enabled_accessibility_services'],
      ['settings', 'get', 'secure', 'android_id'],
      ['settings', 'get', 'secure', 'bluetooth_name'],
      ['appops', 'set', 'com.example', 'CAMERA', 'deny'],
      ['am', 'start', '-n', 'com.example/.Main'],
      ['cmd', 'package', 'uninstall', 'com.example'],
      ['content', 'query', '--uri', 'content://sms/inbox'],
      ['dumpsys', 'notification', '--noredact'],
      ['dumpsys', 'deviceidle', 'whitelist', '+com.example'],
      ['logcat', '-d'],
      ['bugreport'],
      ['rm', '-rf', '/sdcard'],
      ['ls', '/sdcard/DCIM'],
      ['cat', '/data/system/users/0/settings_secure.xml'],
      ['reboot'],
      ['svc', 'wifi', 'disable'],
      ['input', 'tap', '1', '1'],
      ['sha256sum', '/sdcard/Download/photo.jpg'],
    ];
    for (const cmd of forbidden) assert.notEqual(checkReadOnlyCommand(cmd), undefined, cmd.join(' '));
  });

  it('refuses shell syntax in any argument', () => {
    for (const bad of ['getprop;reboot', 'a|b', '$(reboot)', '`id`', 'a&&b', 'x>y', 'a b', "it's", 'a\nb']) {
      assert.notEqual(checkReadOnlyCommand(['ls', bad]), undefined, bad);
    }
    assert.notEqual(checkReadOnlyCommand(['getprop', 'ro.x;reboot']), undefined);
  });

  it('only hashes installed app files under /data/app, in small batches', () => {
    assert.equal(checkReadOnlyCommand(['sha256sum', '/data/app/~~x==/com.a-y==/base.apk']), undefined);
    assert.notEqual(checkReadOnlyCommand(['sha256sum', '/data/app/../data/com.a/db']), undefined);
    assert.notEqual(checkReadOnlyCommand(['sha256sum', '/system/app/X/X.apk']), undefined);
    const many = Array.from({ length: 21 }, (_, i) => `/data/app/p${i}/base.apk`);
    assert.notEqual(checkReadOnlyCommand(['sha256sum', ...many]), undefined);
  });

  it('adbShell refuses before adb is even started', async () => {
    const fake = fakeAdb(new Map());
    await assert.rejects(
      adbShell({ adbPath: 'adb', exec: fake.exec }, 'SERIAL1', ['pm', 'uninstall', 'com.example'], { timeoutMs: 1000, maxBufferBytes: 1000 }),
      ReadOnlyPolicyError,
    );
    assert.equal(fake.calls.length, 0);
  });

  it('adbShell passes arguments as an array (no host shell) with the serial', async () => {
    const fake = fakeAdb(new Map([['getprop', { stdout: '[a]: [b]\n' }]]));
    const r = await adbShell({ adbPath: 'adb', exec: fake.exec }, 'SERIAL1', ['getprop'], { timeoutMs: 1000, maxBufferBytes: 1000 });
    assert.equal(r.stdout, '[a]: [b]\n');
    assert.deepEqual(fake.calls[0], ['-s', 'SERIAL1', 'shell', 'getprop']);
  });
});

describe('findAdb', () => {
  const files = (...paths: string[]) => (p: string) => paths.includes(p);

  it('uses an explicit --adb file, or adb inside an explicit folder', () => {
    const e = { env: {}, platform: 'linux' as const, homedir: '/home/u', isFile: files('/opt/pt/adb') };
    assert.equal(findAdb('/opt/pt/adb', e).found?.path, '/opt/pt/adb');
    assert.equal(findAdb('/opt/pt', e).found?.path, '/opt/pt/adb');
    assert.equal(findAdb('/nope/adb', e).rejected, 'not-found');
  });

  it('refuses scripts (they would need a shell)', () => {
    const e = { env: {}, platform: 'win32' as const, homedir: 'C:\\Users\\u', isFile: () => true };
    assert.equal(findAdb('C:\\tools\\adb.bat', e).rejected, 'script-not-supported');
  });

  it('searches PATH for adb.exe on Windows and skips relative PATH entries', () => {
    const e = {
      env: { Path: '.;tools;C:\\Android\\platform-tools;C:\\Windows' },
      platform: 'win32' as const,
      homedir: 'C:\\Users\\u',
      isFile: files('C:\\Android\\platform-tools\\adb.exe', 'tools\\adb.exe', 'adb.exe'),
    };
    const r = findAdb(undefined, e);
    assert.equal(r.found?.path, 'C:\\Android\\platform-tools\\adb.exe');
    assert.equal(r.found?.source, 'path');
    assert.ok(!r.searched.includes('tools\\adb.exe'));
  });

  it('falls back to ANDROID_HOME and common unzip folders', () => {
    const sdk = findAdb(undefined, { env: { PATH: '/usr/bin', ANDROID_HOME: '/sdk' }, platform: 'linux', homedir: '/home/u', isFile: files('/sdk/platform-tools/adb') });
    assert.equal(sdk.found?.source, 'sdk');
    const dl = findAdb(undefined, { env: { PATH: '/usr/bin' }, platform: 'darwin', homedir: '/Users/u', isFile: files('/Users/u/Downloads/platform-tools/adb') });
    assert.equal(dl.found?.path, '/Users/u/Downloads/platform-tools/adb');
    assert.equal(dl.found?.source, 'common');
  });

  it('reports where it looked when adb is missing', () => {
    const r = findAdb(undefined, { env: { PATH: '/usr/bin:/bin' }, platform: 'linux', homedir: '/home/u', isFile: () => false });
    assert.equal(r.found, undefined);
    assert.ok(r.searched.includes('/usr/bin/adb'));
  });
});
