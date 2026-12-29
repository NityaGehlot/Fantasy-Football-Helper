// app/services/chatFormat.ts
// Turns an assistant reply into lines the chat bubble can style: **bold** spans, bullet rows
// ("• ", "- ", "* ") with a hanging indent, numbered rows, "#" headings and blank-line gaps.

export type Span = { text: string; bold: boolean };
export type ChatLine =
  | { kind: 'gap' }
  | { kind: 'heading'; spans: Span[] }
  | { kind: 'bullet'; marker: string; spans: Span[] }
  | { kind: 'text'; spans: Span[] };

export function parseSpans(line: string): Span[] {
  const spans: Span[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last) spans.push({ text: line.slice(last, m.index), bold: false });
    spans.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < line.length) spans.push({ text: line.slice(last), bold: false });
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
    const bullet = line.match(/^\s*(?:[•*-]|(\d+)[.)])\s+(.*)$/);
    if (bullet) { out.push({ kind: 'bullet', marker: bullet[1] ? `${bullet[1]}.` : '•', spans: parseSpans(bullet[2]) }); continue; }
    out.push({ kind: 'text', spans: parseSpans(line) });
  }
  while (out.length && out[out.length - 1].kind === 'gap') out.pop();
  return out;
}
