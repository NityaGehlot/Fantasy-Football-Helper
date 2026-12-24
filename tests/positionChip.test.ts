import { test } from "node:test";
import assert from "node:assert/strict";
import { positionChip } from "../app/theme";

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("position badge text is readable on the page in light and dark mode", () => {
  for (const pos of ["QB", "RB", "WR", "TE", "K", "DEF", "FLEX"]) {
    assert.ok(contrast(positionChip(pos, false).color, "#ffffff") >= 4.5, `${pos} light`);
    assert.ok(contrast(positionChip(pos, true).color, "#15171c") >= 4.5, `${pos} dark`);
  }
});

test("badges are a soft tint, not a solid fill", () => {
  assert.match(positionChip("QB", false).backgroundColor, /^#[0-9a-f]{6}[0-9a-f]{2}$/i);
});
