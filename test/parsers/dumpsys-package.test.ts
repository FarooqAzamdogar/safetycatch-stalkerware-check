import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { parseDumpsysPackage } from '../../src/parsers/dumpsys-package.ts';
import { fixtureDir } from '../helpers.ts';

const read = (fixture: string): string => readFileSync(path.join(fixtureDir(fixture), 'dumpsys_package.txt'), 'utf8');

describe('parseDumpsysPackage', () => {
  it('reads the Android 15 layout (appId, user-level firstInstallTime, runtime permissions)', () => {
    const r = parseDumpsysPackage(read('clean'));
    assert.equal(r.looksValid, true);
    assert.equal(r.truncated, false);
    const wa = r.packages.get('com.whatsapp');
    assert.ok(wa);
    assert.equal(wa.appId, 10245);
    assert.equal(wa.installer, 'com.android.vending');
    assert.equal(wa.user0?.firstInstallTime, '2025-03-02 18:22:10');
    assert.equal(wa.targetSdk, 34);
    assert.ok(wa.grantedPermissions.has('android.permission.CAMERA'));
    // granted=false must not count as granted
    assert.equal(wa.grantedPermissions.has('android.permission.ACCESS_FINE_LOCATION'), false);
    assert.ok(wa.requestedPermissions.has('android.permission.ACCESS_FINE_LOCATION'));
  });

  it('keeps the active package when the same name appears under "Hidden system packages"', () => {
    const r = parseDumpsysPackage(read('clean'));
    assert.ok(r.hiddenSystemPackages.has('com.android.vending'));
    assert.equal(r.packages.get('com.android.vending')?.codePath?.startsWith('/data/app/'), true);
  });

  it('reads the Android 11 layout (userId, package-level firstInstallTime, installInitiatingPackageName)', () => {
    const r = parseDumpsysPackage(read('stalkerware'));
    const spy = r.packages.get('com.systemservice');
    assert.ok(spy);
    assert.equal(spy.appId, 10287);
    assert.equal(spy.firstInstallTime, '2026-11-20 21:47:12');
    assert.equal(spy.initiatingInstaller, 'com.android.chrome');
    assert.ok(spy.user0?.disabledComponents.has('com.systemservice.MainActivity'));
  });

  it('reads the Android 5 layout (grantedPermissions, no runtime permissions)', () => {
    const r = parseDumpsysPackage(read('legacy'));
    const fs = r.packages.get('com.wondershare.famisafe.kids');
    assert.ok(fs?.grantedPermissions.has('android.permission.READ_SMS'));
    assert.equal(fs?.firstInstallTime, '2026-11-02 18:44:21');
    assert.equal(fs?.user0?.installed, true);
  });

  it('reads resolver tables: services by action and activity categories', () => {
    const r = parseDumpsysPackage(read('banking-trojan'));
    const hce = r.services.get('android.nfc.cardemulation.action.HOST_APDU_SERVICE') ?? [];
    assert.deepEqual(
      hce.map((e) => e.component),
      ['com.example.parcel.tracking/com.example.parcel.tracking.nfc.CardService'],
    );
    const main = r.activities.get('android.intent.action.MAIN') ?? [];
    assert.ok(main.some((e) => e.pkg === 'com.example.player.hd' && e.categories.includes('android.intent.category.LAUNCHER')));
  });

  it('marks output that ends inside "Packages:" as truncated and keeps the partial package', () => {
    const r = parseDumpsysPackage(read('malformed'));
    assert.equal(r.truncated, true);
    assert.equal(r.packages.get('com.example.cutoff')?.truncated, true);
    assert.equal(r.packages.has('Bad Package Name!'), false);
    assert.equal(r.packages.get('com.whatsapp')?.timeStamp, undefined);
  });

  it('ignores runtime permissions of other users', () => {
    const text = [
      'Packages:',
      '  Package [com.example.multi] (abc123):',
      '    appId=10400',
      '    flags=[ HAS_CODE ]',
      '    User 0: ceDataInode=1 installed=true hidden=false stopped=false enabled=0',
      '      runtime permissions:',
      '        android.permission.CAMERA: granted=false, flags=[ ]',
      '    User 10: ceDataInode=2 installed=true hidden=false stopped=false enabled=0',
      '      runtime permissions:',
      '        android.permission.CAMERA: granted=true, flags=[ ]',
      '',
      'Queries:',
    ].join('\n');
    const r = parseDumpsysPackage(text);
    assert.equal(r.packages.get('com.example.multi')?.grantedPermissions.has('android.permission.CAMERA'), false);
  });

  it('reports a missing service instead of pretending the phone has no apps', () => {
    const r = parseDumpsysPackage("Can't find service: package\n");
    assert.equal(r.looksValid, false);
    assert.match(r.error ?? '', /Can't find service/);
  });
});
