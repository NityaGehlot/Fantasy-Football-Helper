import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";


test("the privacy note matches what the extension now does", () => {
  const privacy = readFileSync(`${__dirname}/../../extension/PRIVACY.md`, "utf8").replace(/\s+/g, " ");
  assert.ok(!privacy.includes("can't send, accept or change trades"));
  assert.match(privacy, /only when you confirm it in FF Helper/);
  assert.match(privacy, /never saves or sends/);
});

test("the help guide and trade tips mention Send in Sleeper", () => {
  assert.match(readFileSync(`${__dirname}/../../app/services/appGuide.ts`, "utf8"), /Send in Sleeper/);
  assert.match(readFileSync(`${__dirname}/../../app/services/tradeFormat.ts`, "utf8"), /Send in Sleeper/);
});
