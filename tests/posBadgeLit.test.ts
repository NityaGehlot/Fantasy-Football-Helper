import { test } from "node:test";
import assert from "node:assert/strict";
import { getPositionColor, litChip } from "../app/theme";

const contrast = (a: string, b: string) => {
  const L = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("yet-to-play badge: brighter than the position color, text readable on it", () => {
  for (const pos of ["QB", "RB", "WR", "TE", "K", "DEF"]) {
    const { backgroundColor, color } = litChip(pos);
    assert.notEqual(backgroundColor, getPositionColor(pos));
    assert.ok(contrast(color, backgroundColor) >= 4.5, `${pos} text contrast`);
  }
});
