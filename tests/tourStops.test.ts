import { test } from "node:test";
import assert from "node:assert/strict";
import { TUTORIAL_STEPS, TOUR_STOP_LABEL } from "../app/services/appGuide";

test("every tour step opens a known part of the app", () => {
  for (const s of TUTORIAL_STEPS) assert.ok(TOUR_STOP_LABEL[s.go], `${s.title} → ${s.go}`);
});

test("tour steps open the screen they describe", () => {
  const go = (re: RegExp) => TUTORIAL_STEPS.find(s => re.test(s.title))!.go;
  assert.equal(TUTORIAL_STEPS[0].go, "Home");
  assert.equal(go(/Pick your team/), "Fantasy");
  assert.equal(go(/Fantasy tab/), "Fantasy");
  assert.equal(go(/Assistant/), "ChatBot");
  assert.equal(go(/^Trades$/), "Trades");
  assert.equal(TUTORIAL_STEPS.find(s => s.topic === "extension")!.go, "Extension");
  assert.equal(TUTORIAL_STEPS[TUTORIAL_STEPS.length - 1].go, "Home");
});

test("every step after the welcome points at a button", () => {
  TUTORIAL_STEPS.slice(1).forEach(s => assert.ok(s.spot && s.spot.length > 0, s.title));
  assert.deepEqual(TUTORIAL_STEPS.find(s => s.title === "Notifications")!.spot, ["bell"]);
  assert.equal(TUTORIAL_STEPS.find(s => s.topic === "add-league")!.go, "Fantasy");
});
