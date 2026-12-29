// app/services/chatFormat.ts
// Turns an assistant reply into lines the chat bubble can style: **bold** spans, bullet rows
// ("• ", "- ", "* ") with a hanging indent, numbered rows, "#" headings and blank-line gaps.

// tone colors a piece of text: gains green, losses and injuries red, warnings amber.
export type Tone = 'good' | 'bad' | 'warn';
export type Span = { text: string; bold: boolean; tone?: Tone };
export type ChatLine =
  | { kind: 'gap' }
  | { kind: 'heading'; spans: Span[] }
  | { kind: 'bullet'; marker: string; spans: Span[] }
  | { kind: 'text'; spans: Span[] };

// +12.7 / -0.4 (gains and losses), ", out)" style injury tags, and "Heads up:" / "Watch out:" labels.
const TONE_RE = /(^|[\s(])([+\-\u2212]\d+(?:\.\d+)?)(?=[\s%),.·]|$)|(, )(out|doubtful|questionable|IR|injured reserve)(?=\))|^(Heads up:|Watch out:|Warning:)/gi;

function toned(text: string, bold: boolean): Span[] {
  const out: Span[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  TONE_RE.lastIndex = 0;
  while ((m = TONE_RE.exec(text))) {
    if (m[0] === '') { TONE_RE.lastIndex++; continue; }
    let start = m.index;
    let piece: string;
    let tone: Tone;
    if (m[2]) { start += m[1].length; piece = m[2]; tone = /^[\-\u2212]/.test(piece) ? 'bad' : 'good'; }
    else if (m[4]) { start += m[3].length; piece = m[4]; tone = 'bad'; }
    else { piece = m[5]; tone = 'warn'; }
    if (start > last) out.push({ text: text.slice(last, start), bold });
    out.push({ text: piece, bold: bold || tone === 'warn', tone });
    last = start + piece.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), bold });
  return out;
}

export function parseSpans(line: string): Span[] {
  const spans: Span[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last) spans.push(...toned(line.slice(last, m.index), false));
    spans.push(...toned(m[1], true));
    last = m.index + m[0].length;
  }
  if (last < line.length) spans.push(...toned(line.slice(last), false));
  return spans.length ? spans : [{ text: '', bold: false }];
}

export function parseChatReply(text: string): ChatLine[] {
  const out: ChatLine[] = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      if (out.length && out[out.length - 1].kind !== 'gap') out.push({ kind: 'gap' });
      continue;
    }
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) { out.push({ kind: 'heading', spans: parseSpans(heading[1].replace(/\*\*/g, '')) }); continue; }
    const whole = line.trim().match(/^\*\*([^*]+)\*\*:?$/);
    if (whole) { out.push({ kind: 'heading', spans: parseSpans(whole[1]) }); continue; }
    const bullet = line.match(/^\s*(?:[•*-]|(\d+)[.)])\s+(.*)$/);
    if (bullet) { out.push({ kind: 'bullet', marker: bullet[1] ? `${bullet[1]}.` : '•', spans: parseSpans(bullet[2]) }); continue; }
    out.push({ kind: 'text', spans: parseSpans(line) });
  }
  while (out.length && out[out.length - 1].kind === 'gap') out.pop();
  return out;
}
