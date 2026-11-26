// Strict validators for identifiers that come from the phone. Anything that is
// ever placed into a device-side command must pass one of these first, so a
// tampered device or fake adb cannot smuggle shell syntax into our commands.

const PACKAGE_RE = /^[A-Za-z0-9_]{1,100}(?:\.[A-Za-z0-9_]{1,100}){0,30}$/;
const COMPONENT_RE = /^([A-Za-z0-9_]{1,100}(?:\.[A-Za-z0-9_]{1,100}){0,30})\/([A-Za-z0-9_.$]{1,300})$/;
// Paths of installed app files. Newer Android uses random base64-like folder
// names such as /data/app/~~Xz1D0lBn6XgS-cuyXQd8ZA==/com.example-AbC_d==/base.apk
const APK_PATH_RE = /^\/(?:data\/app|data\/priv-app|system|system_ext|product|vendor|odm|oem|apex)\/[A-Za-z0-9._~=+\-/]{1,400}\.apk$/;

export function isPackageName(value: string): boolean {
  return value.length <= 255 && PACKAGE_RE.test(value);
}

/** Parse "pkg/cls" or "pkg/.cls". Returns undefined if not a clean component. */
export function parseComponent(value: string): { pkg: string; cls: string } | undefined {
  const v = value.trim();
  if (v.length > 512) return undefined;
  const m = COMPONENT_RE.exec(v);
  if (!m || m[1] === undefined || m[2] === undefined) return undefined;
  const cls = m[2].startsWith('.') ? `${m[1]}${m[2]}` : m[2];
  return { pkg: m[1], cls };
}

export function isApkPath(value: string): boolean {
  if (!APK_PATH_RE.test(value)) return false;
  return !value.split('/').some((seg) => seg === '..' || seg === '.');
}

/** Only third-party app files live under /data/app. */
export function isThirdPartyApkPath(value: string): boolean {
  return isApkPath(value) && value.startsWith('/data/app/');
}

export function isSha256Hex(value: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(value);
}

export function isSha1Hex(value: string): boolean {
  return /^[0-9a-fA-F]{40}$/.test(value);
}
