// A small, strict parser for the subset of YAML used by Echap's indicator
// files: block mappings, block sequences (including "compact" sequences at the
// same indent as their key), plain and quoted scalars, empty/simple flow
// collections and comments. Anything else (anchors, aliases, tags, block
// scalars, multi-documents, complex keys) is rejected, which keeps hostile
// input from exploding (no alias expansion) and makes format drift visible:
// `update-iocs` then refuses the file and keeps the copy it already has.

export type YamlValue = string | null | YamlValue[] | { [key: string]: YamlValue };

export class YamlSubsetError extends Error {
  readonly line: number;
  constructor(message: string, line: number) {
    super(`${message} (line ${line})`);
    this.name = 'YamlSubsetError';
    this.line = line;
  }
}

interface Line {
  indent: number;
  content: string;
  no: number;
}

export interface YamlLimits {
  maxBytes: number;
  maxLineLength: number;
  maxDepth: number;
  maxNodes: number;
}

const DEFAULT_LIMITS: YamlLimits = { maxBytes: 8 * 1024 * 1024, maxLineLength: 4000, maxDepth: 16, maxNodes: 1_000_000 };
const KEY_OK = /^[A-Za-z0-9_][A-Za-z0-9_ .-]{0,99}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripComment(raw: string, no: number): string {
  let quote: '"' | "'" | undefined;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quote) {
      if (c === '\\' && quote === '"') {
        i++;
        continue;
      }
      if (c === quote) quote = undefined;
      continue;
    }
    if ((c === '"' || c === "'") && (i === 0 || /[\s:\-[,]/.test(raw[i - 1] ?? ''))) {
      quote = c;
      continue;
    }
    if (c === '#' && (i === 0 || raw[i - 1] === ' ' || raw[i - 1] === '\t')) return raw.slice(0, i);
  }
  if (quote) throw new YamlSubsetError('unterminated quoted string', no);
  return raw;
}

function splitKey(content: string): { key: string; rest: string } | undefined {
  const m = /:(?: |$)/.exec(content);
  if (!m) return undefined;
  const key = content.slice(0, m.index).trim();
  if (!KEY_OK.test(key)) return undefined;
  return { key, rest: content.slice(m.index + 1).trim() };
}

function isSeqItem(content: string): boolean {
  return content === '-' || content.startsWith('- ');
}

export function parseYamlSubset(text: string, limits: Partial<YamlLimits> = {}): YamlValue {
  const lim: YamlLimits = { ...DEFAULT_LIMITS, ...limits };
  if (text.length > lim.maxBytes) throw new YamlSubsetError(`file is larger than ${lim.maxBytes} bytes`, 0);
  const rawLines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const lines: Line[] = [];
  let sawContent = false;
  for (let i = 0; i < rawLines.length; i++) {
    const no = i + 1;
    const raw = rawLines[i] ?? '';
    if (raw.length > lim.maxLineLength) throw new YamlSubsetError('line too long', no);
    const leading = /^[ \t]*/.exec(raw)?.[0] ?? '';
    if (leading.includes('\t') && raw.trim().length > 0) throw new YamlSubsetError('tabs are not allowed for indentation', no);
    const content = stripComment(raw, no).trimEnd();
    if (content.trim().length === 0) continue;
    const trimmed = content.trim();
    if (trimmed === '---') {
      if (sawContent) throw new YamlSubsetError('multiple documents are not supported', no);
      continue;
    }
    if (trimmed === '...') break;
    if (trimmed.startsWith('%')) throw new YamlSubsetError('directives are not supported', no);
    sawContent = true;
    lines.push({ indent: leading.length, content: trimmed, no });
  }
  if (lines.length === 0) return null;

  let pos = 0;
  let nodes = 0;

  const count = (no: number): void => {
    nodes++;
    if (nodes > lim.maxNodes) throw new YamlSubsetError('too many values', no);
  };

  const scalar = (raw: string, no: number): YamlValue => {
    count(no);
    const v = raw.trim();
    if (v === '' || v === '~' || v === 'null' || v === 'Null' || v === 'NULL') return null;
    const first = v[0];
    if (first === '&' || first === '*' || first === '!') throw new YamlSubsetError('anchors, aliases and tags are not supported', no);
    if (first === '|' || first === '>') throw new YamlSubsetError('block scalars are not supported', no);
    if (first === '?' && (v.length === 1 || v[1] === ' ')) throw new YamlSubsetError('complex keys are not supported', no);
    if (first === "'") {
      if (v.length < 2 || !v.endsWith("'")) throw new YamlSubsetError('bad single-quoted string', no);
      return v.slice(1, -1).replace(/''/g, "'");
    }
    if (first === '"') {
      if (v.length < 2 || !v.endsWith('"')) throw new YamlSubsetError('bad double-quoted string', no);
      const inner = v.slice(1, -1);
      return inner.replace(/\\(["\\/nt])/g, (_m, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));
    }
    if (first === '[') {
      if (!v.endsWith(']')) throw new YamlSubsetError('bad flow sequence', no);
      const inner = v.slice(1, -1).trim();
      if (inner === '') return [];
      if (/[[\]{}]/.test(inner)) throw new YamlSubsetError('nested flow collections are not supported', no);
      return inner.split(',').map((item) => scalar(item, no));
    }
    if (first === '{') {
      if (v === '{}') return Object.create(null) as { [key: string]: YamlValue };
      throw new YamlSubsetError('flow mappings are not supported', no);
    }
    return v;
  };

  const parseBlock = (depth: number): YamlValue => {
    const line = lines[pos];
    if (!line) return null;
    if (depth > lim.maxDepth) throw new YamlSubsetError('nesting too deep', line.no);
    return isSeqItem(line.content) ? parseSeq(line.indent, depth) : parseMap(line.indent, depth);
  };

  const parseSeq = (indent: number, depth: number): YamlValue[] => {
    const arr: YamlValue[] = [];
    while (pos < lines.length) {
      const line = lines[pos] as Line;
      if (line.indent < indent) break;
      if (line.indent > indent) throw new YamlSubsetError('unexpected indentation', line.no);
      if (!isSeqItem(line.content)) break;
      count(line.no);
      const afterDash = line.content === '-' ? '' : line.content.slice(1);
      const rest = afterDash.trimStart();
      const itemIndent = indent + 1 + (afterDash.length - rest.length);
      if (rest === '') {
        pos++;
        const next = lines[pos];
        arr.push(next && next.indent > indent ? parseBlock(depth + 1) : null);
      } else if (isSeqItem(rest) || splitKey(rest)) {
        // "- key: value" or "- - item": continue parsing as if the content
        // started on its own line at the item's column.
        lines[pos] = { indent: itemIndent, content: rest, no: line.no };
        arr.push(parseBlock(depth + 1));
      } else {
        arr.push(scalar(rest, line.no));
        pos++;
      }
    }
    return arr;
  };

  const parseMap = (indent: number, depth: number): { [key: string]: YamlValue } => {
    const obj = Object.create(null) as { [key: string]: YamlValue };
    while (pos < lines.length) {
      const line = lines[pos] as Line;
      if (line.indent < indent) break;
      if (line.indent > indent) throw new YamlSubsetError('unexpected indentation', line.no);
      if (isSeqItem(line.content)) break;
      const kv = splitKey(line.content);
      if (!kv) throw new YamlSubsetError('expected "key: value"', line.no);
      if (FORBIDDEN_KEYS.has(kv.key)) throw new YamlSubsetError(`key "${kv.key}" is not allowed`, line.no);
      if (Object.prototype.hasOwnProperty.call(obj, kv.key)) throw new YamlSubsetError(`duplicate key "${kv.key}"`, line.no);
      count(line.no);
      pos++;
      if (kv.rest !== '') {
        obj[kv.key] = scalar(kv.rest, line.no);
        continue;
      }
      const next = lines[pos];
      if (next && next.indent > indent) {
        obj[kv.key] = parseBlock(depth + 1);
      } else if (next && next.indent === indent && isSeqItem(next.content)) {
        obj[kv.key] = parseSeq(indent, depth + 1);
      } else {
        obj[kv.key] = null;
      }
    }
    return obj;
  };

  // A document that is a single scalar or flow collection, e.g. "[]".
  const first = lines[0] as Line;
  if (lines.length === 1 && !isSeqItem(first.content) && !splitKey(first.content)) return scalar(first.content, first.no);
  const value = parseBlock(0);
  if (pos < lines.length) {
    const line = lines[pos] as Line;
    throw new YamlSubsetError('unexpected content', line.no);
  }
  return value;
}
