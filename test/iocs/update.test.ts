import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { toJson } from '../../src/iocs/indicators.ts';
import { loadIndicators } from '../../src/iocs/store.ts';
import { DownloadError, updateIndicators, type FetchFn } from '../../src/iocs/update.ts';
import { FIXED_NOW, ROOT, syntheticIndicators, tempDir } from '../helpers.ts';

// Build Echap-shaped files big enough to pass the "looks complete" check.
function bigEchap(): { ioc: string; watch: string; csv: string } {
  let ioc = '';
  for (let i = 0; i < 60; i++) {
    ioc += `- name: App${i}\n  type: stalkerware\n  packages:\n  - com.example.app${i}\n  - com.example.app${i}.helper\n\n`;
  }
  const watch = '- name: Family\n  type: watchware\n  packages:\n  - com.example.family\n';
  const csv = `SHA256,Package Name,Certificate,Version,App\n${'c'.repeat(64)},com.example.app1,,1,App1\n`;
  return { ioc, watch, csv };
}

interface Seen {
  urls: string[];
  inits: (RequestInit | undefined)[];
}

function fakeFetch(files: { ioc: string; watch: string; csv: string }, opts: { apiFails?: boolean; status?: number; hugeBody?: boolean } = {}): { fetch: FetchFn; seen: Seen } {
  const seen: Seen = { urls: [], inits: [] };
  const fetch: FetchFn = async (url, init) => {
    seen.urls.push(url);
    seen.inits.push(init);
    if (url.startsWith('https://api.github.com/')) {
      if (opts.apiFails) return new Response('rate limited', { status: 403 });
      return new Response(JSON.stringify([{ sha: '1'.repeat(40), commit: { committer: { date: '2026-11-20T10:00:00Z' } } }]), { status: 200 });
    }
    if (opts.status !== undefined) return new Response('nope', { status: opts.status });
    if (opts.hugeBody) return new Response('x'.repeat(9 * 1024 * 1024), { status: 200 });
    if (url.endsWith('/ioc.yaml')) return new Response(files.ioc, { status: 200 });
    if (url.endsWith('/watchware.yaml')) return new Response(files.watch, { status: 200 });
    if (url.endsWith('/samples.csv')) return new Response(files.csv, { status: 200 });
    return new Response('not found', { status: 404 });
  };
  return { fetch, seen };
}

describe('update-iocs', () => {
  it('downloads all files from one commit over HTTPS, without redirects, and stores them', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const out = path.join(dir, 'echap-indicators.json');
      const { fetch, seen } = fakeFetch(bigEchap());
      const result = await updateIndicators({ fetch, now: () => FIXED_NOW, outputFile: out });
      assert.equal(result.set.apps.length, 61);
      assert.equal(result.set.source.commit, '1'.repeat(40));
      assert.ok(seen.urls.every((u) => u.startsWith('https://')));
      assert.ok(seen.urls.slice(1).every((u) => u.includes(`/${'1'.repeat(40)}/`)));
      assert.ok(seen.inits.every((i) => i?.redirect === 'error'));
      const ua = (seen.inits[0]?.headers as Record<string, string>)['User-Agent'] ?? '';
      assert.match(ua, /^safetycatch-stalkerware-check\/\d/);
      assert.ok(existsSync(out));
      assert.ok(!existsSync(`${out}.${process.pid}.tmp`));
    } finally {
      cleanup();
    }
  });

  it('falls back to the master branch when GitHub does not give a commit id', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const { fetch, seen } = fakeFetch(bigEchap(), { apiFails: true });
      const result = await updateIndicators({ fetch, now: () => FIXED_NOW, outputFile: path.join(dir, 'x.json') });
      assert.equal(result.usedBranchFallback, true);
      assert.equal(result.set.source.commit, null);
      assert.ok(seen.urls.some((u) => u.includes('/master/ioc.yaml')));
    } finally {
      cleanup();
    }
  });

  it('refuses HTTP errors, oversized files and incomplete data, and keeps the old file', async () => {
    const { dir, cleanup } = tempDir();
    try {
      const out = path.join(dir, 'keep.json');
      writeFileSync(out, 'previous');
      await assert.rejects(updateIndicators({ fetch: fakeFetch(bigEchap(), { status: 404 }).fetch, now: () => FIXED_NOW, outputFile: out }), DownloadError);
      await assert.rejects(updateIndicators({ fetch: fakeFetch(bigEchap(), { hugeBody: true }).fetch, now: () => FIXED_NOW, outputFile: out }), DownloadError);
      const small = { ioc: '- name: One\n  packages:\n  - com.example.one\n', watch: '[]\n', csv: 'SHA256,Package Name,Certificate,Version,App\n' };
      await assert.rejects(updateIndicators({ fetch: fakeFetch(small).fetch, now: () => FIXED_NOW, outputFile: out }), /incomplete/);
      assert.equal(readFileSync(out, 'utf8'), 'previous');
    } finally {
      cleanup();
    }
  });
});

describe('choosing which indicator copy to use', () => {
  const pinnedFile = path.join(ROOT, 'data', 'echap-indicators.json');

  it('uses the shipped copy when nothing was downloaded', () => {
    const r = loadIndicators({ dataDir: path.join(ROOT, 'test', 'no-such-dir'), pinnedFile });
    assert.equal(r.origin, 'pinned');
    assert.deepEqual(r.warnings, []);
  });

  it('prefers a newer downloaded copy, and ignores a corrupt one with a warning', () => {
    const { dir, cleanup } = tempDir();
    try {
      const newer = syntheticIndicators();
      newer.source.commitDate = '2027-01-01T00:00:00Z';
      writeFileSync(path.join(dir, 'echap-indicators.json'), JSON.stringify(toJson(newer)));
      assert.equal(loadIndicators({ dataDir: dir, pinnedFile }).origin, 'updated');
      const older = syntheticIndicators();
      older.source.commitDate = '2020-01-01T00:00:00Z';
      writeFileSync(path.join(dir, 'echap-indicators.json'), JSON.stringify(toJson(older)));
      assert.equal(loadIndicators({ dataDir: dir, pinnedFile }).origin, 'pinned');
      writeFileSync(path.join(dir, 'echap-indicators.json'), '{"format": "broken"');
      const r = loadIndicators({ dataDir: dir, pinnedFile });
      assert.equal(r.origin, 'pinned');
      assert.equal(r.warnings.length, 1);
    } finally {
      cleanup();
    }
  });

  it('an explicit --iocs file must be valid', () => {
    const { dir, cleanup } = tempDir();
    try {
      const f = path.join(dir, 'bad.json');
      writeFileSync(f, '[]');
      assert.throws(() => loadIndicators({ explicitFile: f, dataDir: dir }));
    } finally {
      cleanup();
    }
  });
});
