import { capText, toLines } from '../util/text.ts';
import { isPackageName } from '../util/validate.ts';

export interface RolesResult {
  /** Role name (e.g. android.app.role.SMS) → holder packages, for user 0. */
  holders: Map<string, string[]>;
  looksValid: boolean;
  error?: string;
}

/**
 * Parse `dumpsys role` (Android 10+). The layout is a nested text dump:
 *   user_id=0 ... roles=[ { name=android.app.role.SMS  holders=com.example } ]
 * Holders may be comma-separated or repeated.
 */
export function parseRoles(output: string): RolesResult {
  const capped = capText(output, 4 * 1024 * 1024);
  const result: RolesResult = { holders: new Map(), looksValid: false };
  const lines = toLines(capped.text);
  if (lines.slice(0, 3).some((l) => /Can't find service|Permission Denial/i.test(l))) {
    result.error = lines.slice(0, 3).join(' ').slice(0, 200);
    return result;
  }
  let user: number | undefined;
  let role: string | undefined;
  for (const raw of lines) {
    const line = raw.trim();
    const userMatch = /^user_id=(\d{1,6})$/.exec(line);
    if (userMatch && userMatch[1] !== undefined) {
      user = Number.parseInt(userMatch[1], 10);
      role = undefined;
      continue;
    }
    const nameMatch = /^name=([A-Za-z0-9_.]{1,200})$/.exec(line);
    if (nameMatch && nameMatch[1] !== undefined) {
      role = nameMatch[1].includes('.role.') ? nameMatch[1] : undefined;
      if (role !== undefined && (user === undefined || user === 0)) {
        result.looksValid = true;
        if (!result.holders.has(role)) result.holders.set(role, []);
      }
      continue;
    }
    const holdersMatch = /^holders=(.*)$/.exec(line);
    if (holdersMatch && holdersMatch[1] !== undefined && role !== undefined && (user === undefined || user === 0)) {
      const list = result.holders.get(role) ?? [];
      for (const h of holdersMatch[1].split(/[,;\s]+/)) {
        if (isPackageName(h) && !list.includes(h) && list.length < 50) list.push(h);
      }
      result.holders.set(role, list);
    }
  }
  return result;
}
