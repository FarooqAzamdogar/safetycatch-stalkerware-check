import { capText, toLines } from '../util/text.ts';

export interface GetpropResult {
  props: Map<string, string>;
  malformedLines: number;
  truncated: boolean;
}

const START_RE = /^\[([A-Za-z0-9_.\-:@]{1,256})\]: \[(.*)$/;
const MAX_PROPS = 10_000;
const MAX_VALUE = 8192;
const MAX_CONTINUATION_LINES = 50;

/**
 * Parse `getprop` output: lines of `[key]: [value]`. Values can span several
 * lines on some OEM builds; such a value ends at a line ending in `]`.
 */
export function parseGetprop(output: string): GetpropResult {
  const capped = capText(output, 4 * 1024 * 1024);
  const props = new Map<string, string>();
  let malformedLines = 0;
  let pendingKey: string | undefined;
  let pendingValue: string[] = [];

  const commit = (key: string, value: string): void => {
    if (props.size < MAX_PROPS) props.set(key, value.slice(0, MAX_VALUE));
  };

  for (const line of toLines(capped.text)) {
    const m = START_RE.exec(line);
    if (m && m[1] !== undefined && m[2] !== undefined) {
      if (pendingKey !== undefined) {
        malformedLines++; // previous multi-line value never closed
        pendingKey = undefined;
        pendingValue = [];
      }
      const rest = m[2];
      if (rest.endsWith(']')) {
        commit(m[1], rest.slice(0, -1));
      } else {
        pendingKey = m[1];
        pendingValue = [rest];
      }
      continue;
    }
    if (pendingKey !== undefined) {
      if (line.endsWith(']')) {
        pendingValue.push(line.slice(0, -1));
        commit(pendingKey, pendingValue.join('\n'));
        pendingKey = undefined;
        pendingValue = [];
      } else if (pendingValue.length >= MAX_CONTINUATION_LINES) {
        malformedLines++;
        pendingKey = undefined;
        pendingValue = [];
      } else {
        pendingValue.push(line);
      }
      continue;
    }
    if (line.trim().length > 0) malformedLines++;
  }
  if (pendingKey !== undefined) malformedLines++;
  return { props, malformedLines, truncated: capped.truncated };
}
