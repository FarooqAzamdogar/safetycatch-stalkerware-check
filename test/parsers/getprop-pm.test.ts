import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseGetprop } from '../../src/parsers/getprop.ts';
import { parsePmList } from '../../src/parsers/pm-list.ts';

describe('parseGetprop', () => {
  it('reads simple [key]: [value] lines', () => {
    const r = parseGetprop('[ro.build.version.sdk]: [34]\n[ro.product.model]: [Pixel 8]\n');
    assert.equal(r.props.get('ro.build.version.sdk'), '34');
    assert.equal(r.props.get('ro.product.model'), 'Pixel 8');
    assert.equal(r.malformedLines, 0);
  });

  it('handles CRLF and CRCRLF line endings from old adb on Windows', () => {
    const r = parseGetprop('[a.b]: [1]\r\n[c.d]: [2]\r\r\n[e.f]: []\r\n');
    assert.equal(r.props.get('a.b'), '1');
    assert.equal(r.props.get('c.d'), '2');
    assert.equal(r.props.get('e.f'), '');
  });

  it('joins multi-line values', () => {
    const r = parseGetprop('[x.multi]: [first\nsecond]\n[x.next]: [ok]\n');
    assert.equal(r.props.get('x.multi'), 'first\nsecond');
    assert.equal(r.props.get('x.next'), 'ok');
  });

  it('does not let an unterminated value swallow the following properties', () => {
    const r = parseGetprop('[x.broken]: [never ends\n[x.after]: [fine]\n');
    assert.equal(r.props.get('x.after'), 'fine');
    assert.equal(r.props.has('x.broken'), false);
    assert.ok(r.malformedLines >= 1);
  });

  it('counts garbage lines instead of failing', () => {
    const r = parseGetprop('hello\n\u0000\u0001\n[ok.key]: [v]\n');
    assert.equal(r.props.get('ok.key'), 'v');
    assert.equal(r.malformedLines, 2);
  });

  it('caps very large input and reports truncation', () => {
    const big = `[a.b]: [1]\n${'x'.repeat(5 * 1024 * 1024)}`;
    const r = parseGetprop(big);
    assert.equal(r.truncated, true);
    assert.equal(r.props.get('a.b'), '1');
  });
});

describe('parsePmList', () => {
  it('reads plain package lines', () => {
    const r = parsePmList('package:com.example.one\npackage:android\n');
    assert.deepEqual([...r.packages.keys()], ['com.example.one', 'android']);
  });

  it('splits -f output at the last "=" (paths contain base64 "=")', () => {
    const r = parsePmList('package:/data/app/~~Ab==/com.example-Cd==/base.apk=com.example\n');
    assert.equal(r.packages.get('com.example')?.path, '/data/app/~~Ab==/com.example-Cd==/base.apk');
  });

  it('reads installer=, uid: and versionCode: tokens in any order', () => {
    const r = parsePmList('package:com.a  installer=com.android.vending\npackage:com.b uid:10123 versionCode:42 installer=null\n');
    assert.equal(r.packages.get('com.a')?.installer, 'com.android.vending');
    assert.equal(r.packages.get('com.b')?.installer, null);
    assert.equal(r.packages.get('com.b')?.uid, 10123);
    assert.equal(r.packages.get('com.b')?.versionCode, '42');
  });

  it('rejects invalid package names and traversal paths', () => {
    const r = parsePmList('package:bad name\npackage:/data/app/../../etc/passwd=com.example.x\npackage:com.ok;rm\n');
    assert.equal(r.packages.has('com.example.x'), true);
    assert.equal(r.packages.get('com.example.x')?.path, undefined);
    assert.equal(r.packages.size, 1);
    assert.ok(r.malformedLines >= 2);
  });

  it('records pm errors such as unknown options', () => {
    const r = parsePmList('Error: Unknown option: -U\n');
    assert.match(r.error ?? '', /Unknown option/);
    assert.equal(r.packages.size, 0);
  });
});
