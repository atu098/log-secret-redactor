import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Draft notes for this log redactor, worked out against the brief:
// - Read and write latin1, so one byte is one character and every
//   non-ASCII byte of the UTF-8 log survives untouched; the three
//   patterns only name ASCII, so matches are the same as on text.
// - Order is fixed: keys first, then emails on the key-redacted
//   text, then cards on the result of both earlier passes.
// - A key inside an email must vanish first and leave no email,
//   while a card glued to an email tail must still be caught.
// - The key pattern is written (?:[sp]k|mfk)_ which matches the
//   same prefixes as (sk|pk|mfk)_ with a cheaper alternation.
// - Emails are found by hopping between '@' signs with indexOf
//   instead of letting a regex try a local part at every word.
// - The local part is the longest run of its characters ending
//   at the '@', never reaching back before the last match end.
// - The domain is the longest run of its characters after '@';
//   the match ends at the rightmost dot followed by 2+ letters,
//   with the letter run taken as far as it goes (a@b.co1 case).
// - Cards keep the brief's own regex: a hand scan over digits
//   measured slower, and \b already treats accented bytes as
//   non-word characters exactly as the rules describe.
// - Nothing is trimmed or re-terminated: CR LF endings and a
//   final line without a line end come out byte for byte.

const LOCAL = new Uint8Array(128);
const DOMAIN = new Uint8Array(128);
const ALPHA = new Uint8Array(128);
for (let c = 0; c < 128; c++) {
  const digit = c >= 48 && c <= 57;
  const alpha = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  if (alpha) ALPHA[c] = 1;
  if (digit || alpha || c === 46 || c === 95 || c === 37 || c === 43 || c === 45) LOCAL[c] = 1;
  if (digit || alpha || c === 46 || c === 45) DOMAIN[c] = 1;
}

function redactEmails(s: string): string {
  let pieces: string[] | null = null;
  let last = 0;
  let pos = 0;
  const n = s.length;
  for (;;) {
    const at = s.indexOf('@', pos);
    if (at < 0) break;
    let ls = at;
    while (ls > last) {
      const c = s.charCodeAt(ls - 1);
      if (c < 128 && LOCAL[c]) ls--;
      else break;
    }
    if (ls === at) { pos = at + 1; continue; }
    let de = at + 1;
    while (de < n) {
      const c = s.charCodeAt(de);
      if (c < 128 && DOMAIN[c]) de++;
      else break;
    }
    let end = -1;
    let d = s.lastIndexOf('.', de - 1);
    while (d > at + 1) {
      let t = d + 1;
      while (t < de) {
        const c = s.charCodeAt(t);
        if (c < 128 && ALPHA[c]) t++;
        else break;
      }
      if (t - d >= 3) { end = t; break; }
      d = s.lastIndexOf('.', d - 1);
    }
    if (end < 0) { pos = at + 1; continue; }
    if (!pieces) pieces = [];
    pieces.push(s.slice(last, ls), '[EMAIL]');
    last = end;
    pos = end;
  }
  if (!pieces) return s;
  pieces.push(s.slice(last));
  return pieces.join('');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
let text = readFileSync(inDir + '/' + name, 'latin1');
text = text.replace(/(?:[sp]k|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]');
text = redactEmails(text);
text = text.replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');
writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), text, 'latin1');
