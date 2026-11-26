// Text helpers shared by parsers and renderers. Everything that comes from a
// phone (ADB output, settings values, property values) is untrusted: it is
// length-capped before parsing and sanitised before display.

/** Default cap for a single ADB output we parse (bytes of UTF-16 text, roughly). */
export const DEFAULT_MAX_TEXT = 8 * 1024 * 1024;

export interface CappedText {
  text: string;
  truncated: boolean;
}

/** Cap very long input before any regex work, and record that it happened. */
export function capText(input: string, max: number = DEFAULT_MAX_TEXT): CappedText {
  if (input.length <= max) return { text: input, truncated: false };
  return { text: input.slice(0, max), truncated: true };
}

/** Normalise CRLF, CRCRLF (old adb on Windows) and lone CR to LF. */
export function normalizeNewlines(input: string): string {
  return input.replace(/\r+\n/g, '\n').replace(/\r/g, '\n');
}

/** Split into lines after normalising line endings; caps the number of lines. */
export function toLines(input: string, maxLines = 2_000_000): string[] {
  const lines = normalizeNewlines(input).split('\n');
  return lines.length > maxLines ? lines.slice(0, maxLines) : lines;
}

/** Count of leading spaces (tabs count as one; ADB output rarely has tabs). */
export function indentOf(line: string): number {
  let i = 0;
  while (i < line.length && (line[i] === ' ' || line[i] === '\t')) i++;
  return i;
}

// C0/C1 control characters (except tab and newline), DEL, and Unicode
// bidirectional overrides/isolates that can make text display differently
// from what it is ("Trojan Source" style spoofing).
const UNSAFE_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩]/g;

/** Remove characters that could control a terminal or spoof displayed text. */
export function sanitizeDisplay(input: string, maxLength = 2000): string {
  const cleaned = input.replace(UNSAFE_CHARS, '�');
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}…` : cleaned;
}

/** Simple word wrap for terminal output. Words longer than width are kept whole. */
export function wrap(text: string, width: number, indent = ''): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/ +/).filter((w) => w.length > 0);
    let line = '';
    for (const word of words) {
      if (line.length === 0) {
        line = word;
      } else if (indent.length + line.length + 1 + word.length <= width) {
        line += ` ${word}`;
      } else {
        out.push(indent + line);
        line = word;
      }
    }
    out.push(indent + line);
  }
  return out;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

