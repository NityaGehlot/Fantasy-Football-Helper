import { test } from "node:test";
import assert from "node:assert/strict";
import { TUTORIAL_STEPS, GUIDE } from "../app/services/appGuide";

test("the sign-up tour suggests the extension and says where to find it later", () => {
  const i = TUTORIAL_STEPS.findIndex(s => s.topic === "extension");
  assert.ok(i > 0 && i < TUTORIAL_STEPS.length - 1, "an extension step before the last step");
  assert.match(TUTORIAL_STEPS[i].body, /settings gear/i);
  assert.match(TUTORIAL_STEPS[i].body, /Browser extension/);
});

test("the help assistant can answer questions about the extension", () => {
  assert.ok(GUIDE.some(g => g.id === "extension"));
});
