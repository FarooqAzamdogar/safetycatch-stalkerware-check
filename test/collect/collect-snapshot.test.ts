import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { ExecResult } from '../../src/adb/exec.ts';
import { checkReadOnlyCommand } from '../../src/adb/policy.ts';
import { collectSnapshot, DeviceLostError } from '../../src/collect/collector.ts';
import { COLLECT_STEPS } from '../../src/collect/steps.ts';
import { analyse } from '../../src/commands/scan.ts';
import { parseSettingsFile } from '../../src/parsers/settings.ts';
import { prepareSnapshotDir, readSnapshotDir, SnapshotError, stderrFileName } from '../../src/snapshot/snapshot.ts';
import { fakeAdb, FIXED_NOW, fixtureDir, pinnedIndicators, scanFixture, tempDir } from '../helpers.ts';

/** Turn a fixture snapshot back into "what the phone would answer" for a fake adb. */
function responsesFromFixture(name: string): Map<string, Partial<ExecResult>> {
  const dir = fixtureDir(name);
  const map = new Map<string, Partial<ExecResult>>();
  for (const step of COLLECT_STEPS) {
    const file = path.join(dir, step.file);
    if (!existsSync(file)) continue;
    const errFile = path.join(dir, stderrFileName(step.file));
    map.set(step.args.join(' '), { stdout: readFileSync(file, 'utf8'), stderr: existsSync(errFile) ? readFileSync(errFile, 'utf8') : '', exitCode: 0 });
  }
  const settings = parseSettingsFile(readFileSync(path.join(dir, 'settings.txt'), 'utf8'));
  for (const [key, value] of settings.values) {
    const [ns, k] = key.split('/');
    map.set(`settings get ${ns} ${k}`, { stdout: `${value ?? 'null'}\n`, exitCode: 0 });
  }
  return map;
}

describe('collect', () => {
  it('writes a snapshot that reads back as verified and gives the same findings', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const out = path.join(dir, 'snap');
      prepareSnapshotDir(out);
      const fake = fakeAdb(responsesFromFixture('stalkerware'));
      const progress: string[] = [];
      await collectSnapshot({ client: { adbPath: 'adb', exec: fake.exec }, serial: 'TESTSERIAL01', deep: false, outDir: out, now: () => FIXED_NOW, onProgress: (k) => progress.push(k) });
      assert.ok(existsSync(path.join(out, 'manifest.json')));
      assert.ok(existsSync(path.join(out, 'SHA256SUMS')));
      assert.ok(progress.includes('collect.step.dumpsysPackage'));
      const snap = readSnapshotDir(out);
      assert.equal(snap.integrity.status, 'verified');
      const fromCollect = analyse(snap, pinnedIndicators(), { recentDays: 30, now: FIXED_NOW, deep: false });
      const direct = scanFixture('stalkerware');
      const ids = (r: typeof direct): string[] => r.apps.flatMap((a) => a.findings.map((f) => `${a.pkg}:${f.ruleId}`)).filter((x) => !x.endsWith('apk-hash')).sort();
      assert.deepEqual(ids(fromCollect), ids(direct));
      assert.deepEqual(fromCollect.deviceFindings.map((f) => f.ruleId), direct.deviceFindings.map((f) => f.ruleId));
    } finally {
      cleanup();
    }
  });

  it('only ever sends read-only commands to the phone', async () => {
    const fake = fakeAdb(responsesFromFixture('clean'));
    await collectSnapshot({ client: { adbPath: 'adb', exec: fake.exec }, serial: 'TESTSERIAL01', deep: true, now: () => FIXED_NOW });
    assert.ok(fake.calls.length > 30);
    for (const call of fake.calls) {
      assert.deepEqual(call.slice(0, 3), ['-s', 'TESTSERIAL01', 'shell']);
      assert.equal(checkReadOnlyCommand(call.slice(3)), undefined, call.join(' '));
    }
  });

  it('--deep hashes only third-party app files, in batches', async () => {
    const fake = fakeAdb(responsesFromFixture('clean'));
    await collectSnapshot({ client: { adbPath: 'adb', exec: fake.exec }, serial: 'TESTSERIAL01', deep: true, now: () => FIXED_NOW });
    const hashed = fake.calls.filter((c) => c[3] === 'sha256sum').flatMap((c) => c.slice(4));
    assert.equal(hashed.length, 4);
    assert.ok(hashed.every((p) => p.startsWith('/data/app/')));
    assert.ok(hashed.some((p) => p.includes('com.whatsapp')));
    assert.ok(!hashed.some((p) => p.includes('com.google.android.gms')), 'updated system apps are not hashed');
  });

  it('stores settings with escaped values', async () => {
    const responses = responsesFromFixture('clean');
    responses.set('settings get global http_proxy', { stdout: 'evil\nglobal/package_verifier_enable=1\n', exitCode: 0 });
    const fake = fakeAdb(responses);
    const snap = await collectSnapshot({ client: { adbPath: 'adb', exec: fake.exec }, serial: 'TESTSERIAL01', deep: false, now: () => FIXED_NOW });
    const settings = parseSettingsFile(snap.outputs.get('settings')?.stdout ?? '');
    assert.equal(settings.values.get('global/http_proxy'), 'evil\nglobal/package_verifier_enable=1');
    assert.equal(settings.values.get('global/package_verifier_enable'), '1'); // the real value, read separately
    assert.equal((snap.outputs.get('settings')?.stdout.match(/^global\/package_verifier_enable=/gm) ?? []).length, 1);
  });

  it('stops cleanly when the phone disconnects and keeps what it read', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const out = path.join(dir, 'snap');
      prepareSnapshotDir(out);
      const responses = responsesFromFixture('clean');
      responses.set('dumpsys package', { stdout: '', stderr: "error: device 'TESTSERIAL01' not found\n", exitCode: 1 });
      const fake = fakeAdb(responses);
      await assert.rejects(
        collectSnapshot({ client: { adbPath: 'adb', exec: fake.exec }, serial: 'TESTSERIAL01', deep: false, outDir: out, now: () => FIXED_NOW }),
        (error: unknown) => error instanceof DeviceLostError && error.partial !== undefined && error.partial.outputs.has('getprop'),
      );
      const manifest = JSON.parse(readFileSync(path.join(out, 'manifest.json'), 'utf8')) as { aborted?: string };
      assert.match(manifest.aborted ?? '', /stopped early/);
    } finally {
      cleanup();
    }
  });
});

describe('snapshot folders', () => {
  it('detects files changed after collection', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const out = path.join(dir, 'snap');
      prepareSnapshotDir(out);
      const fake = fakeAdb(responsesFromFixture('clean'));
      await collectSnapshot({ client: { adbPath: 'adb', exec: fake.exec }, serial: 'TESTSERIAL01', deep: false, outDir: out, now: () => FIXED_NOW });
      writeFileSync(path.join(out, 'settings.txt'), 'global/package_verifier_enable=1\n');
      const snap = readSnapshotDir(out);
      assert.equal(snap.integrity.status, 'modified');
      assert.ok(snap.integrity.problems.some((p) => p.includes('settings.txt')));
      const report = analyse(snap, pinnedIndicators(), { recentDays: 30, now: FIXED_NOW, deep: false });
      assert.ok(report.summary.warnings.length > 0);
    } finally {
      cleanup();
    }
  });

  it('reads fixture folders without a manifest and says integrity cannot be confirmed', () => {
    const snap = readSnapshotDir(fixtureDir('clean'));
    assert.equal(snap.integrity.status, 'no-manifest');
    assert.ok(snap.outputs.has('dumpsys_package'));
  });

  it('refuses to collect into a folder that already has files', () => {
    assert.throws(() => prepareSnapshotDir(fixtureDir('clean')), SnapshotError);
  });

  it('refuses folders without any snapshot files, and ignores unknown files', () => {
    const { dir, cleanup } = tempDir();
    try {
      writeFileSync(path.join(dir, 'notes.txt'), 'not a snapshot');
      assert.throws(() => readSnapshotDir(dir), SnapshotError);
      writeFileSync(path.join(dir, 'getprop.txt'), '[ro.build.version.sdk]: [34]\n');
      const snap = readSnapshotDir(dir);
      assert.deepEqual([...snap.outputs.keys()], ['getprop']);
    } finally {
      cleanup();
    }
  });
});
