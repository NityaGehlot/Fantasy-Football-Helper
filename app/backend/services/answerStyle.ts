// app/backend/services/answerStyle.ts
// The layout every assistant reply follows, written by the AI or by the app itself. The app
// shows **bold**, "•" bullets and blank lines as formatting, so replies can use those.

export const ANSWER_STYLE = `HOW TO LAY OUT EVERY REPLY (always):
- Organized, clear, helpful and easy to scan. Answer first, then the details.
- Line 1 is the answer in one short sentence, with the key player or move in **bold**.
- Then short "•" bullets: one idea each, with the number that backs it and a few words on what it means.
- Put a blank line between separate parts (for example each option or each trade). Give each part a **bold** title line.
- Write every change in points with its sign (+3.2 or -1.5) so gains and losses stand out.
- Use only **bold**, "•" bullets and blank lines. No tables, no "#" headings, no dividers, no emoji.
- No greeting, no filler, no restating the question, no repeating the same point.`;
