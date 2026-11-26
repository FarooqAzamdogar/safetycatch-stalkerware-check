import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { t } from '../../src/i18n/index.ts';
import { LINKS } from '../../src/i18n/links.ts';
import { renderHtml, renderJson } from '../../src/report/html.ts';
import { renderTerminal } from '../../src/report/terminal.ts';
import { sanitizeDisplay, wrap } from '../../src/util/text.ts';
import { scanFixture } from '../helpers.ts';

const SAFETY_PHRASES = [
  'can alert the person who installed it',
  'Make a safety plan first',
  'Keep evidence',
  'Use a safer device',
  'call your local emergency number',
  'did not change, remove or install anything',
];

describe('terminal report', () => {
  const text = renderTerminal(scanFixture('stalkerware'), { color: false, width: 88 });

  it('starts with the safety section, before the summary and findings', () => {
    const safety = text.indexOf(t('safety.heading').toUpperCase());
    assert.ok(safety > 0);
    assert.ok(safety < text.indexOf('SUMMARY'));
    assert.ok(safety < text.indexOf('APPS TO LOOK AT'));
  });

  it('contains every safety message and help link', () => {
    for (const p of SAFETY_PHRASES) assert.ok(text.includes(p), p);
    for (const url of [LINKS.casGetHelp, LINKS.casSurvivors, LINKS.lila, LINKS.nnedvSpyware]) assert.ok(text.includes(url), url);
  });

  it('shows severities as words so colour is never the only signal', () => {
    assert.ok(text.includes('[CRITICAL]'));
    assert.ok(text.includes('[MEDIUM]'));
    assert.ok(!text.includes('\u001b['), 'no ANSI codes when colour is off');
  });

  it('adds official "more information" links to findings that have one', () => {
    assert.ok(text.includes(`More information: ${LINKS.playProtect}`));
    assert.ok(text.includes(`More information: ${LINKS.androidVersion}`));
  });

  it('uses colour only when asked', () => {
    assert.ok(renderTerminal(scanFixture('stalkerware'), { color: true, width: 88 }).includes('\u001b[1;31m'));
  });

  it('strips control characters coming from the phone', () => {
    const out = renderTerminal(scanFixture('malformed'), { color: false, width: 88 });
    assert.ok(!out.includes('\u0007'));
    assert.ok(!out.includes('\u001b'));
    assert.ok(out.includes('Generic'));
  });

  it('never says the phone is safe', () => {
    const clean = renderTerminal(scanFixture('clean'), { color: false, width: 88 });
    assert.ok(!/your phone is safe|phone is clean|no stalkerware (was )?found|you are safe/i.test(clean));
    assert.ok(clean.includes('not proof'));
  });
});

describe('HTML report', () => {
  const html = renderHtml(scanFixture('malformed'));

  it('is self-contained: strict CSP, no scripts, no external resources', () => {
    assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
    assert.ok(!/<script/i.test(html));
    assert.ok(!/<[a-z][^>]*\s(src|srcset)=/i.test(html), 'no tag loads anything');
    assert.ok(!/<link\b/i.test(html));
    assert.ok(!/url\(/i.test(html));
    assert.ok(!/@import/i.test(html));
  });

  it('escapes hostile text from the phone', () => {
    assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(!html.includes('\u0007'));
  });

  it('puts safety first and links only to verified https help pages', () => {
    const safety = html.indexOf('id="safety-h"');
    assert.ok(safety > 0 && safety < html.indexOf('id="summary-h"'));
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    const allowed = new Set<string>([...Object.values(LINKS), '#summary']);
    for (const h of hrefs) assert.ok(allowed.has(h ?? ''), `unexpected link ${h}`);
    assert.ok(html.includes('rel="noopener noreferrer"'));
    for (const p of SAFETY_PHRASES) assert.ok(html.includes(p.replace(/'/g, '&#39;')), p);
  });

  it('is accessible: language, headings and text severity labels', () => {
    assert.match(html, /<html lang="en">/);
    assert.match(html, /<h1>/);
    assert.ok(html.includes('class="skip"'));
    const stalker = renderHtml(scanFixture('stalkerware'));
    assert.ok(stalker.includes('>CRITICAL</span>'));
  });
});

describe('JSON report', () => {
  const report = scanFixture('banking-trojan');
  const json = JSON.parse(renderJson(report)) as Record<string, unknown>;

  it('has a versioned format and the same content as the report object', () => {
    assert.equal(json['format'], 'safetycatch-stalkerware-check/report@1');
    assert.equal((json['apps'] as unknown[]).length, report.apps.length);
  });

  it('carries the safety guidance, links and indicator attribution', () => {
    const safety = json['safety'] as { paragraphs: string[]; links: { url: string }[] };
    assert.ok(safety.paragraphs.some((p) => p.includes('safety plan')));
    assert.ok(safety.links.every((l) => l.url.startsWith('https://')));
    const ind = json['indicators'] as { license: string; attribution: string };
    assert.equal(ind.license, 'CC-BY-4.0');
    assert.match(ind.attribution, /Echap/);
  });
});

describe('text helpers', () => {
  it('sanitizeDisplay removes terminal escapes and bidi overrides', () => {
    assert.equal(sanitizeDisplay('a\u001b[31mb‮c'), 'a�[31mb�c');
    assert.equal(sanitizeDisplay('x'.repeat(10), 4), 'xxxx…');
  });

  it('wrap keeps lines within the width', () => {
    for (const line of wrap('one two three four five six seven eight nine ten', 12, '  ')) assert.ok(line.length <= 14, line);
  });
});
