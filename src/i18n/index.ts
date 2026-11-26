import { en, type MessageKey } from './en.ts';

export type { MessageKey } from './en.ts';

export type MessageVars = Readonly<Record<string, string | number>>;

const catalog: Readonly<Record<MessageKey, string>> = en;

/** Look up a message and fill {placeholders}. Unknown placeholders are left visible. */
export function t(key: MessageKey, vars: MessageVars = {}): string {
  const template = catalog[key];
  return template.replace(/\{([A-Za-z][A-Za-z0-9_]{0,40})\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

/** Pick "<key>.one" or "<key>.other" by count. */
export function tn(base: string, count: number, vars: MessageVars = {}): string {
  const key = `${base}.${count === 1 ? 'one' : 'other'}`;
  if (!hasMessage(key)) throw new Error(`missing plural message ${key}`);
  return t(key, { count, ...vars });
}

export function hasMessage(key: string): key is MessageKey {
  return Object.prototype.hasOwnProperty.call(catalog, key);
}

/** Look up a message whose key is built at runtime (rule ids, sources). */
export function tk(key: string, vars: MessageVars = {}): string {
  if (!hasMessage(key)) throw new Error(`missing message ${key}`);
  return t(key, vars);
}

export function allMessageKeys(): MessageKey[] {
  return Object.keys(catalog) as MessageKey[];
}
