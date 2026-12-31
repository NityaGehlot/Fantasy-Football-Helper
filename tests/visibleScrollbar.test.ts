import { test } from "node:test";
import assert from "node:assert/strict";
import { scrollbarCss } from "../app/services/scrollbarCss";

test("visible scrollbar css targets only marked panes and uses the theme colors", () => {
  const css = scrollbarCss("#aaa", "#777", "transparent");
  for (const line of css.split("\n")) assert.match(line, /^\[data-scrollbar="visible"\]/);
  assert.match(css, /scrollbar-color:#aaa transparent/);
  assert.match(css, /::-webkit-scrollbar-thumb\{background:#aaa/);
  assert.match(css, /::-webkit-scrollbar-thumb:hover\{background:#777/);
});
