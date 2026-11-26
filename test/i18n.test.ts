import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { allMessageKeys, hasMessage, t, tk, tn } from '../src/i18n/index.ts';
import { LINKS, SAFETY_LINKS } from '../src/i18n/links.ts';
import { SOURCE_IDS } from '../src/model/types.ts';
import { PRODUCT } from '../src/product.ts';
import { SURVEILLANCE_CAPABILITIES } from '../src/rules/rules.ts';
import { SEVERITIES } from '../src/rules/types.ts';
import { ROOT } from './helpers.ts';

describe('message catalog', () => {
  it('has no empty messages', () => {
    for (const key of allMessageKeys()) assert.ok(t(key).trim().length > 0, key);
  });

  it('has a label for every severity, data source, capability and help link', () => {
    for (const s of SEVERITIES) {
      assert.ok(hasMessage(`severity.${s}`), s);
      assert.ok(hasMessage(`severity.tag.${s}`), s);
    }
    for (const s of SOURCE_IDS) assert.ok(hasMessage(`source.${s}`), s);
    for (const c of SURVEILLANCE_CAPABILITIES) assert.ok(hasMessage(`cap.${c}`), c);
    for (const l of SAFETY_LINKS) assert.ok(hasMessage(`link.${l}`), l);
  });

  it('fills placeholders and picks plural forms', () => {
    assert.equal(t('evidence.version', { version: '1.2' }), 'App version: 1.2');
    assert.match(tn('summary.critical', 1), /an app/);
    assert.match(tn('summary.critical', 2), /2 apps/);
    assert.throws(() => tk('no.such.key'));
  });

  it('keeps sentences short enough to read easily', () => {
    for (const key of allMessageKeys().filter((k) => k.startsWith('rule.') || k.startsWith('safety.'))) {
      for (const sentence of t(key).split(/(?<=[.!?])\s+/)) {
        const words = sentence.split(/\s+/).filter(Boolean).length;
        assert.ok(words <= 40, `${key}: ${words} words in "${sentence}"`);
      }
    }
  });
});

describe('links', () => {
  it('are all https and unique', () => {
    const urls = Object.values(LINKS);
    assert.equal(new Set(urls).size, urls.length);
    for (const u of urls) assert.match(u, /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//);
  });
});

describe('project metadata', () => {
  it('package.json version and name match the product constants', () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { name: string; version: string; bin: Record<string, string> };
    assert.equal(pkg.name, PRODUCT.id);
    assert.equal(pkg.version, PRODUCT.version);
    assert.ok(pkg.bin[PRODUCT.cli]);
  });
});
