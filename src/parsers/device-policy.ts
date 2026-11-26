import { capText, indentOf, toLines } from '../util/text.ts';
import { isPackageName, parseComponent } from '../util/validate.ts';

export interface DeviceAdmin {
  component: string;
  pkg: string;
  user: number;
}

export interface OwnerInfo {
  pkg: string;
  component?: string;
  user?: number;
}

export interface DevicePolicyResult {
  activeAdmins: DeviceAdmin[];
  deviceOwner?: OwnerInfo;
  profileOwners: OwnerInfo[];
  looksValid: boolean;
  error?: string;
}

const ADMINS_HEADER_RE = /^Enabled Device Admins \(User (\d{1,6})/;
const ADMIN_LINE_RE = /^([A-Za-z0-9_.]{1,255}\/[A-Za-z0-9_.$]{1,300}):\s*$/;
const DEVICE_OWNER_RE = /^Device Owner:\s*$/;
const PROFILE_OWNER_RE = /^Profile Owner \(User (\d{1,6})\):\s*$/;
const COMPONENT_INFO_RE = /ComponentInfo\{([A-Za-z0-9_.]{1,255}\/[A-Za-z0-9_.$]{1,300})\}/;

/** Parse `dumpsys device_policy` (Android 5 to 16 layouts). */
export function parseDevicePolicy(output: string): DevicePolicyResult {
  const capped = capText(output, 8 * 1024 * 1024);
  const result: DevicePolicyResult = { activeAdmins: [], profileOwners: [], looksValid: false };
  const lines = toLines(capped.text);
  if (lines.slice(0, 3).some((l) => /Can't find service|Permission Denial/i.test(l))) {
    result.error = lines.slice(0, 3).join(' ').slice(0, 200);
    return result;
  }
  let block: { kind: 'admins'; user: number; indent: number } | { kind: 'owner'; owner: OwnerInfo; indent: number; device: boolean } | undefined;

  const closeOwner = (): void => {
    if (block?.kind === 'owner' && isPackageName(block.owner.pkg)) {
      if (block.device) result.deviceOwner = block.owner;
      else result.profileOwners.push(block.owner);
    }
  };

  for (const line of lines) {
    if (line.trim().length === 0) continue;
    const indent = indentOf(line);
    const text = line.slice(indent);
    if (/Device Policy Manager|Enabled Device Admins/.test(text)) result.looksValid = true;

    if (block && indent <= block.indent) {
      closeOwner();
      block = undefined;
    }

    const admins = ADMINS_HEADER_RE.exec(text);
    if (admins && admins[1] !== undefined) {
      block = { kind: 'admins', user: Number.parseInt(admins[1], 10), indent };
      continue;
    }
    if (DEVICE_OWNER_RE.test(text)) {
      block = { kind: 'owner', owner: { pkg: '' }, indent, device: true };
      continue;
    }
    const po = PROFILE_OWNER_RE.exec(text);
    if (po && po[1] !== undefined) {
      block = { kind: 'owner', owner: { pkg: '', user: Number.parseInt(po[1], 10) }, indent, device: false };
      continue;
    }
    if (!block) continue;

    if (block.kind === 'admins') {
      const m = ADMIN_LINE_RE.exec(text);
      if (m && m[1] !== undefined) {
        const comp = parseComponent(m[1]);
        if (comp && result.activeAdmins.length < 1000) {
          result.activeAdmins.push({ component: `${comp.pkg}/${comp.cls}`, pkg: comp.pkg, user: block.user });
        }
      }
      continue;
    }
    // Owner block: admin=ComponentInfo{pkg/cls} and/or package=pkg
    const ci = COMPONENT_INFO_RE.exec(text);
    if (ci && ci[1] !== undefined) {
      const comp = parseComponent(ci[1]);
      if (comp) {
        block.owner.component = `${comp.pkg}/${comp.cls}`;
        if (block.owner.pkg === '') block.owner.pkg = comp.pkg;
      }
      continue;
    }
    const pkgLine = /^package=([A-Za-z0-9_.]{1,255})\s*$/.exec(text);
    if (pkgLine && pkgLine[1] !== undefined && isPackageName(pkgLine[1])) block.owner.pkg = pkgLine[1];
  }
  closeOwner();
  return result;
}
