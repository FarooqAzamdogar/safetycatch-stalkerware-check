import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { knownSnapshotFiles } from '../collect/steps.ts';
import { PRODUCT, SNAPSHOT_FORMAT } from '../product.ts';

// A snapshot is a folder of raw ADB outputs plus manifest.json (what ran,
// when, exit codes, SHA-256 of every file) and SHA256SUMS (same hashes in the
// format `sha256sum -c` understands). It lets an advocate analyse a phone
// later without the phone, and shows whether files changed since collection.

export interface StepRecord {
  id: string;
  file: string;
  command: string[];
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
  spawnError?: string;
  durationMs: number;
  bytes: number;
  sha256: string;
  stderrFile?: string;
  stderrSha256?: string;
}

export interface SnapshotManifest {
  format: string;
  tool: { name: string; version: string };
  createdAt: string;
  completedAt?: string;
  deep: boolean;
  aborted?: string;
  adb: { protocol?: string; release?: string };
  device: { serial: string; model?: string; product?: string };
  steps: StepRecord[];
}

export interface StepOutput {
  id: string;
  stdout: string;
  stderr: string;
  record?: StepRecord;
}

export type IntegrityStatus = 'verified' | 'modified' | 'no-manifest' | 'live';

export interface Snapshot {
  origin: { kind: 'live'; serial: string } | { kind: 'directory'; path: string };
  manifest?: SnapshotManifest;
  outputs: Map<string, StepOutput>;
  integrity: { status: IntegrityStatus; problems: string[] };
}

export function sha256OfText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function stderrFileName(file: string): string {
  return file.replace(/\.txt$/, '.stderr.txt');
}

const MAX_FILE_BYTES = 200 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

function readRegularFile(file: string, maxBytes: number): string | undefined {
  if (!existsSync(file)) return undefined;
  const st = lstatSync(file);
  // Refuse symlinks and special files: a crafted snapshot must not make us
  // read files from elsewhere on the computer.
  if (!st.isFile()) throw new SnapshotError(`${path.basename(file)} is not a regular file`);
  if (st.size > maxBytes) throw new SnapshotError(`${path.basename(file)} is too large`);
  return readFileSync(file, 'utf8');
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseManifest(text: string): SnapshotManifest {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SnapshotError('manifest.json is not valid JSON');
  }
  if (!isRecord(data) || data['format'] !== SNAPSHOT_FORMAT) throw new SnapshotError('manifest.json has an unknown format');
  const stepsRaw = Array.isArray(data['steps']) ? data['steps'] : [];
  const steps: StepRecord[] = [];
  for (const s of stepsRaw.slice(0, 500)) {
    if (!isRecord(s) || typeof s['id'] !== 'string' || typeof s['file'] !== 'string') continue;
    const rec: StepRecord = {
      id: s['id'].slice(0, 100),
      file: s['file'].slice(0, 200),
      command: Array.isArray(s['command']) ? s['command'].filter((c): c is string => typeof c === 'string').slice(0, 50) : [],
      exitCode: typeof s['exitCode'] === 'number' ? s['exitCode'] : null,
      timedOut: s['timedOut'] === true,
      truncated: s['truncated'] === true,
      durationMs: typeof s['durationMs'] === 'number' ? s['durationMs'] : 0,
      bytes: typeof s['bytes'] === 'number' ? s['bytes'] : 0,
      sha256: typeof s['sha256'] === 'string' ? s['sha256'] : '',
    };
    if (typeof s['spawnError'] === 'string') rec.spawnError = s['spawnError'].slice(0, 100);
    if (typeof s['stderrFile'] === 'string') rec.stderrFile = s['stderrFile'].slice(0, 200);
    if (typeof s['stderrSha256'] === 'string') rec.stderrSha256 = s['stderrSha256'];
    steps.push(rec);
  }
  const tool = isRecord(data['tool']) ? data['tool'] : {};
  const adb = isRecord(data['adb']) ? data['adb'] : {};
  const device = isRecord(data['device']) ? data['device'] : {};
  const manifest: SnapshotManifest = {
    format: SNAPSHOT_FORMAT,
    tool: { name: String(tool['name'] ?? '').slice(0, 100), version: String(tool['version'] ?? '').slice(0, 40) },
    createdAt: typeof data['createdAt'] === 'string' ? data['createdAt'].slice(0, 40) : '',
    deep: data['deep'] === true,
    adb: {},
    device: { serial: typeof device['serial'] === 'string' ? device['serial'].slice(0, 128) : '' },
    steps,
  };
  if (typeof data['completedAt'] === 'string') manifest.completedAt = data['completedAt'].slice(0, 40);
  if (typeof data['aborted'] === 'string') manifest.aborted = data['aborted'].slice(0, 300);
  if (typeof adb['protocol'] === 'string') manifest.adb.protocol = adb['protocol'].slice(0, 40);
  if (typeof adb['release'] === 'string') manifest.adb.release = adb['release'].slice(0, 40);
  if (typeof device['model'] === 'string') manifest.device.model = device['model'].slice(0, 128);
  if (typeof device['product'] === 'string') manifest.device.product = device['product'].slice(0, 128);
  return manifest;
}

/** Read a snapshot folder. Only known file names are read; nothing else in the folder is touched. */
export function readSnapshotDir(dir: string): Snapshot {
  if (!existsSync(dir) || !lstatSync(dir).isDirectory()) throw new SnapshotError(`${dir} is not a folder`);
  const outputs = new Map<string, StepOutput>();
  const problems: string[] = [];
  let manifest: SnapshotManifest | undefined;
  const manifestText = readRegularFile(path.join(dir, 'manifest.json'), MAX_MANIFEST_BYTES);
  if (manifestText !== undefined) manifest = parseManifest(manifestText);
  const records = new Map((manifest?.steps ?? []).map((r) => [r.id, r]));

  for (const [id, file] of knownSnapshotFiles()) {
    const stdout = readRegularFile(path.join(dir, file), MAX_FILE_BYTES);
    if (stdout === undefined) {
      if (records.has(id)) problems.push(`${file} is listed in the manifest but missing`);
      continue;
    }
    const stderr = readRegularFile(path.join(dir, stderrFileName(file)), MAX_FILE_BYTES) ?? '';
    const record = records.get(id);
    const output: StepOutput = { id, stdout, stderr };
    if (record) {
      output.record = record;
      if (record.sha256 !== sha256OfText(stdout)) problems.push(`${file} has changed since it was collected`);
      if (record.stderrSha256 !== undefined && record.stderrSha256 !== sha256OfText(stderr)) {
        problems.push(`${stderrFileName(file)} has changed since it was collected`);
      }
    } else if (manifest) {
      problems.push(`${file} is not listed in the manifest`);
    }
    outputs.set(id, output);
  }
  if (outputs.size === 0) throw new SnapshotError(`${dir} does not contain any snapshot files`);
  const status: IntegrityStatus = manifest === undefined ? 'no-manifest' : problems.length > 0 ? 'modified' : 'verified';
  const snapshot: Snapshot = { origin: { kind: 'directory', path: dir }, outputs, integrity: { status, problems } };
  if (manifest) snapshot.manifest = manifest;
  return snapshot;
}

/** Prepare an output folder for a new snapshot. Refuses to mix with existing files. */
export function prepareSnapshotDir(dir: string): void {
  if (existsSync(dir)) {
    if (!lstatSync(dir).isDirectory()) throw new SnapshotError(`${dir} exists and is not a folder`);
    if (readdirSync(dir).length > 0) throw new SnapshotError(`${dir} already contains files; choose a new folder so evidence is not mixed`);
  }
  mkdirSync(dir, { recursive: true });
}

export function writeStepFiles(dir: string, file: string, stdout: string, stderr: string): { sha256: string; bytes: number; stderrFile?: string; stderrSha256?: string } {
  writeFileSync(path.join(dir, file), stdout, 'utf8');
  const result: { sha256: string; bytes: number; stderrFile?: string; stderrSha256?: string } = {
    sha256: sha256OfText(stdout),
    bytes: Buffer.byteLength(stdout, 'utf8'),
  };
  if (stderr.length > 0) {
    const errFile = stderrFileName(file);
    writeFileSync(path.join(dir, errFile), stderr, 'utf8');
    result.stderrFile = errFile;
    result.stderrSha256 = sha256OfText(stderr);
  }
  return result;
}

export function writeManifest(dir: string, manifest: SnapshotManifest): void {
  writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const sums: string[] = [];
  for (const s of manifest.steps) {
    sums.push(`${s.sha256}  ${s.file}`);
    if (s.stderrFile !== undefined && s.stderrSha256 !== undefined) sums.push(`${s.stderrSha256}  ${s.stderrFile}`);
  }
  writeFileSync(path.join(dir, 'SHA256SUMS'), `${sums.join('\n')}\n`, 'utf8');
}

export function newManifest(serial: string, createdAt: Date, deep: boolean): SnapshotManifest {
  return {
    format: SNAPSHOT_FORMAT,
    tool: { name: PRODUCT.id, version: PRODUCT.version },
    createdAt: createdAt.toISOString(),
    deep,
    adb: {},
    device: { serial },
    steps: [],
  };
}
