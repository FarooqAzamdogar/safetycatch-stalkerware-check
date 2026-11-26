import { createHash } from 'node:crypto';
import { INDICATORS_FORMAT } from '../product.ts';
import { isPackageName, isSha1Hex, isSha256Hex } from '../util/validate.ts';
import { IndicatorFormatError, type IndicatorApp, type IndicatorFileRef, type IndicatorSample, type IndicatorSet, type IndicatorType } from './indicators.ts';
import { parseYamlSubset, type YamlValue } from './yaml-subset.ts';

export const ECHAP = {
  name: 'Echap stalkerware-indicators',
  repository: 'https://github.com/AssoEchap/stalkerware-indicators',
  owner: 'AssoEchap',
  repo: 'stalkerware-indicators',
  branch: 'master',
  license: 'CC-BY-4.0',
  attribution:
    'Stalkerware indicators by Echap (https://echap.eu.org/), maintained by Julien Voisin, Tek and contributors, ' +
    'from https://github.com/AssoEchap/stalkerware-indicators, licensed under CC BY 4.0 ' +
    '(https://creativecommons.org/licenses/by/4.0/). Echap notes the indicators are not a complete detection ' +
    'and come with no guarantee of accuracy.',
  changes:
    'Converted from YAML/CSV to JSON. Kept app names, aliases, type, Android package names, signing-certificate ' +
    'SHA-1 fingerprints and sample SHA-256 hashes. Dropped websites, distribution sites, C2 domains/IPs and iOS ' +
    'bundle IDs. Entries that are not valid Android package names, SHA-1 or SHA-256 values were skipped.',
  files: ['ioc.yaml', 'watchware.yaml', 'samples.csv'] as const,
} as const;

/** Minimum size for a downloaded set to be accepted (protects against a broken or truncated download). */
export const MIN_ACCEPTED_APPS = 50;
export const MIN_ACCEPTED_PACKAGES = 100;

export interface EchapRawFiles {
  iocYaml: string;
  watchwareYaml: string;
  samplesCsv: string;
}

export interface EchapSourceInfo {
  commit: string | null;
  commitDate: string | null;
  retrievedAt: string;
  urls: Record<(typeof ECHAP.files)[number], string>;
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function asStringList(v: YamlValue | undefined): string[] {
  if (v === undefined || v === null) return [];
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  return [];
}

interface ConvertStats {
  skippedPackages: number;
}

function convertYamlApps(text: string, defaultType: IndicatorType, file: string, stats: ConvertStats): IndicatorApp[] {
  let doc: YamlValue;
  try {
    doc = parseYamlSubset(text);
  } catch (error) {
    throw new IndicatorFormatError(`${file}: ${(error as Error).message}`);
  }
  if (!Array.isArray(doc)) throw new IndicatorFormatError(`${file}: expected a list of apps`);
  const apps: IndicatorApp[] = [];
  for (const entry of doc) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) throw new IndicatorFormatError(`${file}: app entry is not a mapping`);
    const name = entry['name'];
    if (typeof name !== 'string' || name.length === 0 || name.length > 200) throw new IndicatorFormatError(`${file}: app without a name`);
    const typeRaw = entry['type'];
    const type: IndicatorType = typeRaw === 'watchware' ? 'watchware' : typeRaw === 'stalkerware' ? 'stalkerware' : defaultType;
    const packages: string[] = [];
    for (const p of asStringList(entry['packages'])) {
      const pkg = p.trim();
      if (isPackageName(pkg) && pkg.includes('.')) {
        if (!packages.includes(pkg)) packages.push(pkg);
      } else {
        stats.skippedPackages++;
      }
    }
    const certificates: string[] = [];
    for (const c of asStringList(entry['certificates'])) {
      const cert = c.trim().replace(/:/g, '').toUpperCase();
      if (isSha1Hex(cert) && !certificates.includes(cert)) certificates.push(cert);
    }
    const aliases = asStringList(entry['names'])
      .map((n) => n.trim())
      .filter((n) => n.length > 0 && n.length <= 200 && n !== name);
    apps.push({ name, aliases: [...new Set(aliases)], type, packages, certificates });
  }
  return apps;
}

/** Minimal RFC 4180 CSV reader (quoted fields, doubled quotes). */
export function parseCsv(text: string, maxRows = 200_000): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"' && field.length === 0) {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || (row[0] ?? '') !== '') rows.push(row);
      row = [];
      if (rows.length >= maxRows) return rows;
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function convertSamples(text: string): { samples: IndicatorSample[]; skipped: number } {
  const rows = parseCsv(text);
  const header = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  const iSha = header.indexOf('sha256');
  const iPkg = header.indexOf('package name');
  const iApp = header.indexOf('app');
  if (iSha < 0 || iPkg < 0 || iApp < 0) throw new IndicatorFormatError('samples.csv: unexpected header');
  const samples: IndicatorSample[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const row of rows.slice(1)) {
    const sha = (row[iSha] ?? '').trim().toLowerCase();
    const pkg = (row[iPkg] ?? '').trim();
    const app = (row[iApp] ?? '').trim().slice(0, 200);
    if (!isSha256Hex(sha) || pkg.length > 255 || app.length === 0) {
      skipped++;
      continue;
    }
    if (seen.has(sha)) continue;
    seen.add(sha);
    samples.push({ sha256: sha, pkg, app });
  }
  return { samples, skipped };
}

/** Convert Echap's raw files into our normalised indicator set. Throws on unexpected structure. */
export function convertEchap(raw: EchapRawFiles, info: EchapSourceInfo): IndicatorSet {
  const stats: ConvertStats = { skippedPackages: 0 };
  const stalker = convertYamlApps(raw.iocYaml, 'stalkerware', 'ioc.yaml', stats);
  const watch = convertYamlApps(raw.watchwareYaml, 'watchware', 'watchware.yaml', stats);
  const apps = [...stalker, ...watch];
  const { samples, skipped } = convertSamples(raw.samplesCsv);
  const packages = new Set(apps.flatMap((a) => a.packages));
  const certificates = new Set(apps.flatMap((a) => a.certificates));
  const files: IndicatorFileRef[] = [
    { name: 'ioc.yaml', url: info.urls['ioc.yaml'], sha256: sha256Hex(raw.iocYaml), bytes: Buffer.byteLength(raw.iocYaml) },
    { name: 'watchware.yaml', url: info.urls['watchware.yaml'], sha256: sha256Hex(raw.watchwareYaml), bytes: Buffer.byteLength(raw.watchwareYaml) },
    { name: 'samples.csv', url: info.urls['samples.csv'], sha256: sha256Hex(raw.samplesCsv), bytes: Buffer.byteLength(raw.samplesCsv) },
  ];
  return {
    format: INDICATORS_FORMAT,
    source: {
      name: ECHAP.name,
      repository: ECHAP.repository,
      commit: info.commit,
      commitDate: info.commitDate,
      retrievedAt: info.retrievedAt,
      license: ECHAP.license,
      attribution: ECHAP.attribution,
      changes: ECHAP.changes,
      files,
      stats: {
        apps: apps.length,
        stalkerware: apps.filter((a) => a.type === 'stalkerware').length,
        watchware: apps.filter((a) => a.type === 'watchware').length,
        packages: packages.size,
        certificates: certificates.size,
        samples: samples.length,
        skippedPackages: stats.skippedPackages,
        skippedSamples: skipped,
      },
    },
    apps,
    samples,
  };
}

/** Sanity check before replacing a stored set with a freshly downloaded one. */
export function checkAcceptable(set: IndicatorSet): string | undefined {
  if (set.apps.length < MIN_ACCEPTED_APPS) return `only ${set.apps.length} apps (expected at least ${MIN_ACCEPTED_APPS})`;
  if (set.source.stats.packages < MIN_ACCEPTED_PACKAGES) return `only ${set.source.stats.packages} package names (expected at least ${MIN_ACCEPTED_PACKAGES})`;
  return undefined;
}
