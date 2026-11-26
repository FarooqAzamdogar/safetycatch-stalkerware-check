import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PRODUCT } from '../product.ts';
import { checkAcceptable, convertEchap, ECHAP, type EchapRawFiles, type EchapSourceInfo } from './echap.ts';
import { toJson, type IndicatorSet } from './indicators.ts';

// `update-iocs` is the only command that uses the network. It talks to two
// hosts only (api.github.com for the latest commit id, raw.githubusercontent.com
// for the files), over HTTPS, with no redirects, a timeout and size caps.
// Nothing about the phone or the user is sent.

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const API_COMMITS = `https://api.github.com/repos/${ECHAP.owner}/${ECHAP.repo}/commits?sha=${ECHAP.branch}&per_page=1`;
const RAW_BASE = `https://raw.githubusercontent.com/${ECHAP.owner}/${ECHAP.repo}`;

const LIMITS: Record<(typeof ECHAP.files)[number], number> = {
  'ioc.yaml': 8 * 1024 * 1024,
  'watchware.yaml': 4 * 1024 * 1024,
  'samples.csv': 16 * 1024 * 1024,
};

export class DownloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DownloadError';
  }
}

async function readCapped(response: Response, maxBytes: number, url: string): Promise<string> {
  const declared = Number.parseInt(response.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(declared) && declared > maxBytes) throw new DownloadError(`${url} is larger than expected (${declared} bytes)`);
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new DownloadError(`${url} is larger than expected (over ${maxBytes} bytes)`);
    }
    chunks.push(value);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks));
}

async function get(fetchFn: FetchFn, url: string, accept: string, maxBytes: number, timeoutMs: number): Promise<string> {
  if (!url.startsWith('https://')) throw new DownloadError('refusing a non-HTTPS URL');
  let response: Response;
  try {
    response = await fetchFn(url, {
      headers: { 'User-Agent': `${PRODUCT.id}/${PRODUCT.version}`, Accept: accept },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new DownloadError(`could not download ${url}: ${(error as Error).message}`);
  }
  if (!response.ok) throw new DownloadError(`could not download ${url}: HTTP ${response.status}`);
  return readCapped(response, maxBytes, url);
}

/** Ask GitHub for the newest commit on the branch so all files come from the same version. */
export async function latestCommit(fetchFn: FetchFn, timeoutMs = 30_000): Promise<{ sha: string; date: string | null } | undefined> {
  try {
    const text = await get(fetchFn, API_COMMITS, 'application/vnd.github+json', 1024 * 1024, timeoutMs);
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data) || data.length === 0) return undefined;
    const first = data[0] as { sha?: unknown; commit?: { committer?: { date?: unknown } } };
    if (typeof first.sha !== 'string' || !/^[0-9a-f]{40}$/.test(first.sha)) return undefined;
    const date = first.commit?.committer?.date;
    return { sha: first.sha, date: typeof date === 'string' && date.length <= 40 ? date : null };
  } catch {
    return undefined;
  }
}

export interface UpdateResult {
  set: IndicatorSet;
  writtenTo: string;
  usedBranchFallback: boolean;
}

export interface UpdateOptions {
  fetch: FetchFn;
  now: () => Date;
  /** Write here instead of <dataDir>/echap-indicators.json (used to refresh the shipped copy). */
  outputFile: string;
  timeoutMs?: number;
}

export async function updateIndicators(options: UpdateOptions): Promise<UpdateResult> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const commit = await latestCommit(options.fetch, timeoutMs);
  const ref = commit?.sha ?? ECHAP.branch;
  const urls = {
    'ioc.yaml': `${RAW_BASE}/${ref}/ioc.yaml`,
    'watchware.yaml': `${RAW_BASE}/${ref}/watchware.yaml`,
    'samples.csv': `${RAW_BASE}/${ref}/samples.csv`,
  };
  const raw: EchapRawFiles = {
    iocYaml: await get(options.fetch, urls['ioc.yaml'], 'text/plain', LIMITS['ioc.yaml'], timeoutMs),
    watchwareYaml: await get(options.fetch, urls['watchware.yaml'], 'text/plain', LIMITS['watchware.yaml'], timeoutMs),
    samplesCsv: await get(options.fetch, urls['samples.csv'], 'text/plain', LIMITS['samples.csv'], timeoutMs),
  };
  const info: EchapSourceInfo = {
    commit: commit?.sha ?? null,
    commitDate: commit?.date ?? null,
    retrievedAt: options.now().toISOString(),
    urls,
  };
  const set = convertEchap(raw, info);
  const problem = checkAcceptable(set);
  if (problem !== undefined) throw new DownloadError(`the downloaded indicators look incomplete: ${problem}`);
  writeAtomic(options.outputFile, `${JSON.stringify(toJson(set), null, 1)}\n`);
  return { set, writtenTo: options.outputFile, usedBranchFallback: commit === undefined };
}

/** Write to a temporary file next to the target, then rename over it. */
export function writeAtomic(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, content, { encoding: 'utf8', mode: 0o644 });
    renameSync(tmp, file);
  } catch (error) {
    rmSync(tmp, { force: true });
    throw error;
  }
}
