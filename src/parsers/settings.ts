import { capText, toLines } from '../util/text.ts';
import { parseComponent } from '../util/validate.ts';

// settings.txt is written by our collector from many `settings get` calls:
//   global/package_verifier_enable=1
//   secure/enabled_accessibility_services=com.a/.Svc:com.b/com.b.Other
//   # could not read global/foo: <reason>
// Values are escaped (\\ and \n) so a hostile value cannot add fake lines.

export function encodeSettingValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
}

export function decodeSettingValue(value: string): string {
  return value.replace(/\\(\\|n|r)/g, (_m, c: string) => (c === 'n' ? '\n' : c === 'r' ? '\r' : '\\'));
}

export interface SettingsResult {
  /** "namespace/key" → value; null when Android answered "null" (not set). */
  values: Map<string, string | null>;
  /** "namespace/key" → reason it could not be read. */
  errors: Map<string, string>;
}

const LINE_RE = /^(global|secure|system)\/([A-Za-z0-9_.-]{1,100})=(.*)$/;
const ERROR_RE = /^# could not read (global|secure|system)\/([A-Za-z0-9_.-]{1,100}): ?(.*)$/;

export function parseSettingsFile(text: string): SettingsResult {
  const result: SettingsResult = { values: new Map(), errors: new Map() };
  for (const line of toLines(capText(text, 2 * 1024 * 1024).text)) {
    const err = ERROR_RE.exec(line);
    if (err && err[1] !== undefined && err[2] !== undefined) {
      result.errors.set(`${err[1]}/${err[2]}`, (err[3] ?? '').slice(0, 200));
      continue;
    }
    const m = LINE_RE.exec(line);
    if (!m || m[1] === undefined || m[2] === undefined || m[3] === undefined) continue;
    const value = decodeSettingValue(m[3]).slice(0, 4096);
    result.values.set(`${m[1]}/${m[2]}`, value === 'null' ? null : value);
  }
  return result;
}

/** Clean the raw stdout of one `settings get` call. */
export function cleanSettingsOutput(stdout: string): string {
  return stdout.replace(/\r/g, '').replace(/\n+$/, '');
}

export interface ComponentRef {
  pkg: string;
  component: string;
}

/**
 * Split colon-separated component lists such as enabled_accessibility_services
 * or enabled_input_methods ("pkg/cls;subtype;subtype:pkg2/cls2").
 */
export function splitComponentList(value: string | null | undefined): ComponentRef[] {
  if (value === null || value === undefined) return [];
  const out: ComponentRef[] = [];
  for (const part of value.slice(0, 16_384).split(':')) {
    const head = part.split(';', 1)[0]?.trim() ?? '';
    if (head.length === 0) continue;
    // Take the leading component even if junk follows it, so a malformed or
    // hostile value cannot hide an enabled service from the check.
    const lead = /^[A-Za-z0-9_.]{1,255}\/[A-Za-z0-9_.$]{1,300}/.exec(head)?.[0];
    const comp = lead === undefined ? undefined : parseComponent(lead);
    if (comp && out.length < 200) out.push({ pkg: comp.pkg, component: `${comp.pkg}/${comp.cls}` });
  }
  return out;
}
