import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appRules, deviceRules, scanFixture } from './helpers.ts';

// End-to-end: each synthetic snapshot through parsers, model, rules and report.

describe('fixture: clean phone (Samsung A54, Android 15)', () => {
  const r = scanFixture('clean');

  it('flags no apps and no settings, and does not claim the phone is safe', () => {
    assert.equal(r.overall, 'none');
    assert.deepEqual(r.apps, []);
    assert.deepEqual(r.deviceFindings, []);
    assert.match(r.summary.notProof, /not proof/);
  });

  it('lists good signs and the checks it could not run', () => {
    assert.deepEqual(r.goodSigns.map((g) => g.ruleId).sort(), ['device.patch-recent', 'device.play-protect-on']);
    assert.ok(r.notChecked.some((n) => n.ruleId === 'device.user-ca-certs' && n.reason === 'missing-data'));
    assert.ok(r.manualChecks.length > 0, 'explains how to check certificates by hand');
  });

  it('does not flag a recent Play Store install or a store app with a battery exemption', () => {
    assert.equal(appRules(r, 'com.duolingo').length, 0);
    assert.equal(appRules(r, 'com.whatsapp').length, 0);
  });
});

describe('fixture: indicator-listed stalkerware (Android 11)', () => {
  const r = scanFixture('stalkerware');

  it('reports the Echap match as critical and names the app family', () => {
    assert.equal(r.overall, 'critical');
    const app = r.apps[0];
    assert.equal(app?.pkg, 'com.systemservice');
    assert.equal(app?.severity, 'critical');
    const ioc = app?.findings.find((f) => f.ruleId === 'ioc.stalkerware-package');
    assert.ok(ioc?.evidence.some((e) => e.includes('TheTruthSpy')));
  });

  it('also explains each warning sign', () => {
    assert.deepEqual(appRules(r, 'com.systemservice'), [
      'app.accessibility-nonstore',
      'app.battery-exempt-nonstore',
      'app.device-admin-nonstore',
      'app.hidden-icon-nonstore',
      'app.monitoring-combo',
      'app.notification-listener-nonstore',
      'app.recent-nonstore',
      'app.sideloaded',
      'app.usage-access-nonstore',
      'fraud.overlay-accessibility-sms',
      'ioc.stalkerware-apk-hash',
      'ioc.stalkerware-package',
    ]);
  });

  it('matches the app file hash against Echap samples when --deep data is present', () => {
    const f = r.apps[0]?.findings.find((x) => x.ruleId === 'ioc.stalkerware-apk-hash');
    assert.ok(f?.evidence.some((e) => e.includes('201625b0ab47')));
  });

  it('flags Play Protect off, very old patches and an unsupported Android version', () => {
    assert.deepEqual(deviceRules(r), ['device.android-unsupported', 'device.patch-very-old', 'device.play-protect-off']);
  });

  it('shows who started the install and when', () => {
    assert.ok(r.apps[0]?.facts.some((x) => x.includes('com.android.chrome')));
    assert.ok(r.apps[0]?.facts.some((x) => x.includes('2026-11-20 21:47:12')));
  });
});

describe('fixture: banking-trojan-like app (Android 13)', () => {
  const r = scanFixture('banking-trojan');

  it('flags the fraud signs on the parcel app without calling it spyware', () => {
    const ids = appRules(r, 'com.example.parcel.tracking');
    for (const id of ['fraud.overlay-accessibility-sms', 'fraud.nfc-card-emulation-nonstore', 'app.sms-role-nonstore', 'app.accessibility-nonstore']) {
      assert.ok(ids.includes(id), id);
    }
    assert.ok(!ids.some((id) => id.startsWith('ioc.')));
    assert.equal(r.overall, 'high');
  });

  it('flags the dropper that can install apps, and shows it as the installer', () => {
    assert.ok(appRules(r, 'com.example.player.hd').includes('app.can-install-apps-nonstore'));
    const parcel = r.apps.find((a) => a.pkg === 'com.example.parcel.tracking');
    assert.match(parcel?.installSource ?? '', /com\.example\.player\.hd/);
  });

  it('gives a store file manager only a low "check this" note', () => {
    assert.deepEqual(appRules(r, 'com.ghisler.android.TotalCommander'), ['app.can-install-apps-store']);
    assert.equal(r.apps.find((a) => a.pkg === 'com.ghisler.android.TotalCommander')?.severity, 'low');
  });
});

describe('fixture: user CA certificate and always-on VPN (Android 15)', () => {
  const r = scanFixture('ca-vpn');

  it('flags traffic interception settings', () => {
    assert.deepEqual(deviceRules(r), [
      'device.adb-install-verification-off',
      'device.always-on-vpn-nonstore',
      'device.global-proxy',
      'device.private-dns-custom',
      'device.user-ca-plus-vpn',
      'device.wireless-debugging-on',
    ]);
  });

  it('includes certificate files, proxy and VPN app as details', () => {
    const ca = r.deviceFindings.find((f) => f.ruleId === 'device.user-ca-plus-vpn');
    assert.ok(ca?.evidence.some((e) => e.includes('9a5ba575.0')));
    assert.ok(ca?.evidence.some((e) => e.includes('com.example.securetunnel')));
    assert.ok(r.deviceFindings.find((f) => f.ruleId === 'device.global-proxy')?.evidence.some((e) => e.includes('192.0.2.10:8080')));
  });
});

describe('fixture: malformed and truncated outputs', () => {
  const r = scanFixture('malformed');

  it('does not crash and lists many checks it could not run', () => {
    assert.ok(r.notChecked.length >= 10);
    assert.ok(r.unreadSources.length >= 4);
  });

  it('still finds what it can, including a service hidden behind a hostile settings value', () => {
    assert.ok(appRules(r, 'com.example.helper').includes('app.accessibility-nonstore'));
    assert.ok(appRules(r, 'com.example.helper').includes('app.keyboard-nonstore'));
  });

  it('never reports a truncated app as clean', () => {
    assert.ok(r.notChecked.some((n) => n.reason === 'partial-data'));
    assert.equal(r.apps.some((a) => a.pkg === 'com.example.cutoff' && a.findings.length > 0), false);
  });
});

describe('fixture: old phone (Android 5.1)', () => {
  const r = scanFixture('legacy');

  it('flags the watchware app and old-phone settings', () => {
    assert.ok(appRules(r, 'com.wondershare.famisafe.kids').includes('ioc.watchware-package'));
    assert.deepEqual(deviceRules(r), ['device.android-unsupported', 'device.patch-very-old', 'device.unknown-sources-legacy']);
  });

  it('falls back to the package dump for app icons when `cmd` is missing', () => {
    assert.ok(appRules(r, 'com.example.notes.backup').includes('app.hidden-icon-nonstore'));
    assert.equal(appRules(r, 'com.wondershare.famisafe.kids').includes('app.hidden-icon-nonstore'), false);
  });
});

describe('fixture: Android 16 with Advanced Protection', () => {
  const r = scanFixture('android16');

  it('reports Advanced Protection and intrusion logging as good signs', () => {
    const aapm = r.goodSigns.find((g) => g.ruleId === 'device.advanced-protection-on');
    assert.ok(aapm?.evidence.some((e) => /intrusion logging/i.test(e)));
  });

  it('treats a password manager with Accessibility as low, not as spyware', () => {
    assert.equal(r.overall, 'low');
    assert.deepEqual(appRules(r, 'com.x8bit.bitwarden'), ['app.accessibility-store']);
  });

  it('respects --recent-days', () => {
    assert.ok(appRules(scanFixture('stalkerware', { recentDays: 3 }), 'com.systemservice').every((id) => id !== 'app.recent-nonstore'));
  });
});
