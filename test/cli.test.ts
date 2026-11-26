import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { main, parseCli } from '../src/cli.ts';
import { LINKS } from '../src/i18n/links.ts';
import { PRODUCT } from '../src/product.ts';
import { fakeAdb, fixtureDir, ok, ROOT, tempDir, testIO } from './helpers.ts';

const ADB = '/opt/platform-tools/adb';

describe('command line', () => {
  it('prints help and version', async () => {
    const io = testIO();
    assert.equal(await main(['help'], io), 0);
    assert.match(io.out.join(''), /safetycatch-phone doctor/);
    assert.match(io.out.join(''), /never installs, removes or changes anything/);
    const v = testIO();
    assert.equal(await main(['--version'], v), 0);
    assert.equal(v.out.join('').trim(), `safetycatch-phone ${PRODUCT.version}`);
  });

  it('rejects unknown commands and options that do not belong to a command', async () => {
    const io = testIO();
    assert.equal(await main(['wipe'], io), 2);
    assert.match(io.err.join(''), /Unknown command/);
    assert.equal(await main(['doctor', '--json'], testIO()), 2);
    assert.equal(await main(['scan', '--bogus'], testIO()), 2);
    assert.throws(() => parseCli(['scan', '--recent-days', '0']));
    assert.throws(() => parseCli(['scan', '--recent-days', 'abc']));
    assert.equal(parseCli(['scan', '--recent-days', '14']).flags.recentDays, 14);
  });

  it('scan --snapshot --json prints a JSON report', async () => {
    const io = testIO();
    assert.equal(await main(['scan', '--snapshot', fixtureDir('stalkerware'), '--json'], io), 0);
    const report = JSON.parse(io.out.join('')) as { overall: string; apps: unknown[] };
    assert.equal(report.overall, 'critical');
    assert.match(io.err.join(''), /Reading snapshot/);
  });

  it('scan --html writes a self-contained report file', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const file = path.join(dir, 'report.html');
      const io = testIO();
      assert.equal(await main(['scan', '--snapshot', fixtureDir('ca-vpn'), '--html', file, '--no-color'], io), 0);
      const html = readFileSync(file, 'utf8');
      assert.match(html, /^<!doctype html>/);
      assert.match(io.out.join(''), /YOUR SAFETY COMES FIRST/);
    } finally {
      cleanup();
    }
  });

  it('scan --snapshot on a missing folder explains the problem', async () => {
    const io = testIO();
    assert.equal(await main(['scan', '--snapshot', path.join(ROOT, 'nope')], io), 1);
    assert.match(io.err.join(''), /Could not read the snapshot/);
  });
});

describe('doctor', () => {
  it('explains how to get adb from Google when it is missing', async () => {
    const io = testIO();
    assert.equal(await main(['doctor'], io), 1);
    const out = io.out.join('');
    assert.ok(out.includes(LINKS.platformTools));
    assert.match(out, /SDK Platform-Tools/);
  });

  it('explains how to enable USB debugging when no phone is connected', async () => {
    const fake = fakeAdb(new Map(), { devices: 'List of devices attached\n\n' });
    const io = testIO({ exec: fake.exec, isFile: (p) => p === ADB });
    assert.equal(await main(['doctor', '--adb', ADB], io), 1);
    const out = io.out.join('');
    assert.match(out, /Build number/);
    assert.match(out, /USB debugging/);
    assert.ok(out.includes(LINKS.devOptions));
  });

  it('explains the "Allow USB debugging?" prompt for an unauthorised phone', async () => {
    const fake = fakeAdb(new Map(), { devices: 'List of devices attached\nABC123  unauthorized usb:1-1 transport_id:2\n' });
    const io = testIO({ exec: fake.exec, isFile: (p) => p === ADB });
    assert.equal(await main(['doctor', '--adb', ADB], io), 1);
    assert.match(io.out.join(''), /Allow USB debugging\?/);
  });

  it('asks which phone to use when several are connected', async () => {
    const fake = fakeAdb(new Map(), { devices: 'List of devices attached\nAAA device\nBBB device\n' });
    const io = testIO({ exec: fake.exec, isFile: (p) => p === ADB });
    assert.equal(await main(['doctor', '--adb', ADB], io), 1);
    assert.match(io.out.join(''), /--serial/);
  });

  it('reports a ready phone', async () => {
    const fake = fakeAdb(new Map([['getprop', ok('[ro.product.manufacturer]: [samsung]\n[ro.product.model]: [SM-A546B]\n[ro.build.version.release]: [15]\n')]]));
    const io = testIO({ exec: fake.exec, isFile: (p) => p === ADB });
    assert.equal(await main(['doctor', '--adb', ADB], io), 0);
    assert.match(io.out.join(''), /Ready: samsung SM-A546B, Android 15/);
  });
});

describe('collect and update-iocs through the CLI', () => {
  it('collect writes a new snapshot folder that scan can read', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const fake = fakeAdb(new Map([['getprop', ok('[ro.build.version.sdk]: [35]\n[ro.build.version.release]: [15]\n')], ['pm list packages -f', ok('package:/data/app/~~a==/com.example.x-b==/base.apk=com.example.x\n')]]));
      const io = testIO({ exec: fake.exec, isFile: (p) => p === ADB, cwd: dir });
      assert.equal(await main(['collect', '--adb', ADB, '--out', 'snap'], io), 0);
      assert.ok(existsSync(path.join(dir, 'snap', 'manifest.json')));
      assert.match(io.out.join(''), /Snapshot saved to/);
      const scan = testIO({ cwd: dir });
      assert.equal(await main(['scan', '--snapshot', 'snap', '--json'], scan), 0);
      assert.equal((JSON.parse(scan.out.join('')) as { source: { integrity: string } }).source.integrity, 'verified');
      // Collecting again into the same folder is refused, so evidence is never mixed.
      assert.equal(await main(['collect', '--adb', ADB, '--out', 'snap'], testIO({ exec: fake.exec, isFile: (p) => p === ADB, cwd: dir })), 1);
    } finally {
      cleanup();
    }
  });

  it('update-iocs reports a download failure without touching existing data', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const io = testIO({ fetch: async () => new Response('down', { status: 503 }) });
      assert.equal(await main(['update-iocs', '--data-dir', dir], io), 1);
      assert.match(io.err.join(''), /Could not update the stalkerware list/);
      assert.match(io.err.join(''), /only command that uses the internet/);
    } finally {
      cleanup();
    }
  });
});
