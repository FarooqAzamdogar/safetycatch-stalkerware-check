import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { checkAcceptable, convertEchap, parseCsv, type EchapSourceInfo } from '../../src/iocs/echap.ts';
import { IndicatorFormatError, IndicatorIndex, parseIndicatorJson, toJson } from '../../src/iocs/indicators.ts';
import { parseYamlSubset, YamlSubsetError } from '../../src/iocs/yaml-subset.ts';
import { INDICATORS_FORMAT } from '../../src/product.ts';
import { pinnedIndicators, ROOT, syntheticIndicators } from '../helpers.ts';

// Synthetic Echap-shaped data. Hostnames are defanged (*.example, *.test) and
// network values use documentation ranges; nothing here is a live indicator.
const IOC_YAML = `# Synthetic indicators in the Echap layout
- name: ExampleSpy
  names:
  - ExampleSpy
  - SpyCo
  type: stalkerware
  packages:
  - com.example.spy
  - com.example.spy   # duplicate on purpose
  - spy-c2.example.test
  certificates:
  - 0123456789ABCDEF0123456789ABCDEF01234567
  - not-a-cert
  certificate_cname_re:
  - ^Kids\\WSafety\\W[0-9]{2}:[0-9]{2}$
  websites:
  - spy.example
  distribution:
    - https://download.example/spy.apk
  c2:
    ips:
    - 192.0.2.1
    domains:
    - c2.example.test

- name : SecondSpy
  type: stalkerware
  packages:
  - com.example.second
  c2:
    ip:
    - 198.51.100.7
`;

const WATCHWARE_YAML = `- name: ExampleFamily
  type: watchware
  packages:
  - com.example.family
  ios_bundles:
  - com.example.family.ios
`;

const SAMPLES_CSV = `SHA256,Package Name,Certificate,Version,App
${'a'.repeat(64)},com.example.spy,0123456789ABCDEF0123456789ABCDEF01234567,3,ExampleSpy
${'B'.repeat(64)},com.example.second,,1,"Second, Spy"
not-a-hash,com.example.bad,,1,Bad
`;

const INFO: EchapSourceInfo = {
  commit: '0'.repeat(40),
  commitDate: '2026-10-20T19:19:33Z',
  retrievedAt: '2026-11-26T09:00:00Z',
  urls: { 'ioc.yaml': 'https://example.org/ioc.yaml', 'watchware.yaml': 'https://example.org/watchware.yaml', 'samples.csv': 'https://example.org/samples.csv' },
};

describe('YAML subset parser', () => {
  it('parses the Echap layout: compact lists, nested c2, "name :" spacing, comments, regex values', () => {
    const doc = parseYamlSubset(IOC_YAML) as Record<string, unknown>[];
    assert.equal(doc.length, 2);
    const first = doc[0] as Record<string, unknown>;
    assert.deepEqual(first['names'], ['ExampleSpy', 'SpyCo']);
    assert.deepEqual((first['c2'] as Record<string, unknown>)['domains'], ['c2.example.test']);
    assert.deepEqual(first['distribution'], ['https://download.example/spy.apk']);
    assert.deepEqual(first['certificate_cname_re'], ['^Kids\\WSafety\\W[0-9]{2}:[0-9]{2}$']);
    assert.equal((doc[1] as Record<string, unknown>)['name'], 'SecondSpy');
  });

  it('supports quoted scalars and simple flow lists', () => {
    const doc = parseYamlSubset("a: 'it''s'\nb: \"x # not a comment\"\nc: []\nd: [one, 'two']\ne:\n") as Record<string, unknown>;
    assert.equal(doc['a'], "it's");
    assert.equal(doc['b'], 'x # not a comment');
    assert.deepEqual(doc['c'], []);
    assert.deepEqual(doc['d'], ['one', 'two']);
    assert.equal(doc['e'], null);
  });

  it('rejects anchors, aliases, tags and block scalars (no alias bombs)', () => {
    for (const bad of ['a: &x 1\n', 'a: *x\n', 'a: !!binary abc\n', 'a: |\n  text\n', '- &a [1]\n- *a\n']) {
      assert.throws(() => parseYamlSubset(bad), YamlSubsetError, bad);
    }
  });

  it('rejects prototype-polluting keys and duplicate keys', () => {
    assert.throws(() => parseYamlSubset('__proto__:\n  polluted: yes\n'), YamlSubsetError);
    assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
    assert.throws(() => parseYamlSubset('a: 1\na: 2\n'), YamlSubsetError);
  });

  it('rejects tabs, bad indentation and oversized input', () => {
    assert.throws(() => parseYamlSubset('a:\n\t- b\n'), YamlSubsetError);
    assert.throws(() => parseYamlSubset('a: 1\n    b: 2\n'), YamlSubsetError);
    assert.throws(() => parseYamlSubset('a: 1\n', { maxBytes: 3 }), YamlSubsetError);
    let deep = 'x:\n';
    for (let i = 1; i < 30; i++) deep += `${'  '.repeat(i)}x:\n`;
    assert.throws(() => parseYamlSubset(deep), YamlSubsetError);
  });
});

describe('Echap conversion', () => {
  const set = convertEchap({ iocYaml: IOC_YAML, watchwareYaml: WATCHWARE_YAML, samplesCsv: SAMPLES_CSV }, INFO);

  it('keeps app names, types, packages and certificates, and drops network indicators', () => {
    assert.equal(set.apps.length, 3);
    const spy = set.apps.find((a) => a.name === 'ExampleSpy');
    assert.deepEqual(spy?.packages, ['com.example.spy']);
    assert.deepEqual(spy?.certificates, ['0123456789ABCDEF0123456789ABCDEF01234567']);
    assert.deepEqual(spy?.aliases, ['SpyCo']);
    assert.equal(set.apps.find((a) => a.name === 'ExampleFamily')?.type, 'watchware');
    const json = JSON.stringify(toJson(set));
    for (const dropped of ['c2.example.test', '192.0.2.1', 'spy.example', 'download.example', 'com.example.family.ios']) {
      assert.ok(!json.includes(dropped), dropped);
    }
  });

  it('skips entries that are not valid package names and counts them', () => {
    assert.equal(set.source.stats.skippedPackages, 1);
    assert.equal(set.source.stats.packages, 3);
  });

  it('reads samples.csv including quoted fields, skipping bad hashes', () => {
    assert.equal(set.samples.length, 2);
    assert.equal(set.samples[1]?.app, 'Second, Spy');
    assert.equal(set.samples[1]?.sha256, 'b'.repeat(64));
    assert.equal(set.source.stats.skippedSamples, 1);
    assert.deepEqual(parseCsv('a,"b ""q"" c"\r\n1,2'), [['a', 'b "q" c'], ['1', '2']]);
  });

  it('records source, commit, file hashes and attribution', () => {
    assert.equal(set.source.commit, '0'.repeat(40));
    assert.equal(set.source.license, 'CC-BY-4.0');
    assert.match(set.source.attribution, /Echap/);
    assert.equal(set.source.files.length, 3);
    assert.match(set.source.files[0]?.sha256 ?? '', /^[0-9a-f]{64}$/);
  });

  it('refuses a suspiciously small download', () => {
    assert.match(checkAcceptable(set) ?? '', /apps/);
  });

  it('rejects a structurally wrong file', () => {
    assert.throws(() => convertEchap({ iocYaml: 'name: not a list\n', watchwareYaml: WATCHWARE_YAML, samplesCsv: SAMPLES_CSV }, INFO), IndicatorFormatError);
    assert.throws(() => convertEchap({ iocYaml: IOC_YAML, watchwareYaml: WATCHWARE_YAML, samplesCsv: 'x,y\n1,2\n' }, INFO), IndicatorFormatError);
  });
});

describe('indicator files', () => {
  it('the shipped copy is valid, attributed, and has no network indicators', () => {
    const text = readFileSync(path.join(ROOT, 'data', 'echap-indicators.json'), 'utf8');
    const set = parseIndicatorJson(text);
    assert.equal(set.format, INDICATORS_FORMAT);
    assert.equal(set.source.license, 'CC-BY-4.0');
    assert.match(set.source.repository, /AssoEchap\/stalkerware-indicators/);
    assert.ok(set.apps.length >= 150);
    assert.ok(set.apps.some((a) => a.type === 'watchware'));
    assert.equal(checkAcceptable(set), undefined);
    assert.ok(!/"(c2|websites|distribution|domains|ips)"/.test(text));
    assert.ok(!/https?:\/\/(?!(raw\.githubusercontent\.com|github\.com|echap\.eu\.org|creativecommons\.org)\/)/.test(text));
  });

  it('rejects tampered or unexpected files', () => {
    const good = toJson(syntheticIndicators());
    assert.throws(() => parseIndicatorJson('not json'), IndicatorFormatError);
    assert.throws(() => parseIndicatorJson(JSON.stringify({ ...good, format: 'other' })), IndicatorFormatError);
    const badPkg = { ...good, apps: [{ ...good.apps[0], packages: ['com.ok', 'rm -rf /'] }] };
    assert.throws(() => parseIndicatorJson(JSON.stringify(badPkg)), IndicatorFormatError);
    const badType = { ...good, apps: [{ ...good.apps[0], type: 'malware' }] };
    assert.throws(() => parseIndicatorJson(JSON.stringify(badType)), IndicatorFormatError);
  });

  it('IndicatorIndex finds apps by package and samples by hash (case-insensitive)', () => {
    const index = new IndicatorIndex(syntheticIndicators());
    assert.equal(index.matchPackage('com.example.stalker.v2')[0]?.name, 'ExampleStalker');
    assert.deepEqual(index.matchPackage('com.example.unknown'), []);
    assert.equal(index.matchSha256('B'.repeat(64))?.app, 'ExampleStalker');
    assert.ok(new IndicatorIndex(pinnedIndicators().set).matchPackage('com.systemservice').length > 0);
  });
});
