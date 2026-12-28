import { test } from "node:test";
import assert from "node:assert/strict";
import { enterKeyAction, insertNewline } from "../app/services/composerKeys";

const k = (o: any = {}) => ({ key: "Enter", ...o });

test("computer: Enter sends; Cmd/Ctrl+Enter adds a line; Shift+Enter keeps the browser's new line", () => {
  assert.equal(enterKeyAction(k(), true), "send");
  assert.equal(enterKeyAction(k({ metaKey: true }), true), "newline");
  assert.equal(enterKeyAction(k({ ctrlKey: true }), true), "newline");
  assert.equal(enterKeyAction(k({ shiftKey: true }), true), "default");
});

test("other keys, typing with an input method, and phones are left alone", () => {
  assert.equal(enterKeyAction(k({ key: "a" }), true), "default");
  assert.equal(enterKeyAction(k({ isComposing: true }), true), "default");
  assert.equal(enterKeyAction(k({ keyCode: 229 }), true), "default");
  assert.equal(enterKeyAction(k(), false), "default");
});

test("insertNewline puts a line break at the cursor, replacing a selection", () => {
  assert.deepEqual(insertNewline("hello world", 5, 5), { text: "hello\n world", cursor: 6 });
  assert.deepEqual(insertNewline("hello world", 5, 11), { text: "hello\n", cursor: 6 });
  assert.deepEqual(insertNewline("", 0, 0), { text: "\n", cursor: 1 });
});
