import { capText, toLines } from '../util/text.ts';

export type DeviceState =
  | 'device'
  | 'unauthorized'
  | 'offline'
  | 'no-permissions'
  | 'authorizing'
  | 'connecting'
  | 'recovery'
  | 'sideload'
  | 'bootloader'
  | 'other';

export interface AdbDevice {
  serial: string;
  state: DeviceState;
  rawState: string;
  model?: string;
  product?: string;
  device?: string;
  transportId?: string;
  usb?: string;
}

const KNOWN_STATES: Record<string, DeviceState> = {
  device: 'device',
  unauthorized: 'unauthorized',
  offline: 'offline',
  authorizing: 'authorizing',
  connecting: 'connecting',
  recovery: 'recovery',
  sideload: 'sideload',
  bootloader: 'bootloader',
};

const SERIAL_RE = /^[A-Za-z0-9._:\-[\]%]{1,128}$/;

/** Parse the output of `adb devices -l`. Unknown lines are ignored. */
export function parseAdbDevices(output: string): AdbDevice[] {
  const devices: AdbDevice[] = [];
  for (const rawLine of toLines(capText(output, 256 * 1024).text)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    if (line.startsWith('*') || line.startsWith('List of devices')) continue; // daemon notices, header
    if (line.startsWith('adb server') || line.startsWith('adb: ')) continue;
    const tokens = line.split(/\s+/);
    const serial = tokens[0] ?? '';
    if (!SERIAL_RE.test(serial) || tokens.length < 2) continue;
    let rawState = tokens[1] ?? '';
    let state: DeviceState = KNOWN_STATES[rawState] ?? 'other';
    let rest = tokens.slice(2);
    if (rawState === 'no' && tokens[2]?.startsWith('permissions')) {
      state = 'no-permissions';
      rawState = 'no permissions';
      rest = [];
    }
    const entry: AdbDevice = { serial, state, rawState };
    for (const token of rest) {
      const idx = token.indexOf(':');
      if (idx <= 0) continue;
      const key = token.slice(0, idx);
      const value = token.slice(idx + 1).slice(0, 128);
      if (key === 'model') entry.model = value;
      else if (key === 'product') entry.product = value;
      else if (key === 'device') entry.device = value;
      else if (key === 'transport_id') entry.transportId = value;
      else if (key === 'usb') entry.usb = value;
    }
    devices.push(entry);
  }
  return devices;
}

/** Parse `adb version` → e.g. "1.0.41" and "37.0.3-14590000". */
export function parseAdbVersion(output: string): { protocol?: string; release?: string } {
  const text = capText(output, 16 * 1024).text;
  const result: { protocol?: string; release?: string } = {};
  const proto = /Android Debug Bridge version ([0-9.]{1,20})/.exec(text);
  if (proto?.[1]) result.protocol = proto[1];
  const rel = /^Version ([0-9A-Za-z.\-_]{1,40})/m.exec(text);
  if (rel?.[1]) result.release = rel[1];
  return result;
}
