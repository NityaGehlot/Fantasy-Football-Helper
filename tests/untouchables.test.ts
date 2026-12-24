import { test } from "node:test";
import assert from "node:assert/strict";
import { pickUntouchables } from "../app/services/tradeFormat";

test("untouchables: the account copy wins; a phone-only list is copied up once", () => {
  assert.deepEqual(pickUntouchables(["1"], ["2"]), { ids: ["1"], upload: false });
  assert.deepEqual(pickUntouchables(null, ["2"]), { ids: ["2"], upload: true });
  assert.deepEqual(pickUntouchables(null, []), { ids: [], upload: false });
  assert.deepEqual(pickUntouchables([], ["2"]), { ids: [], upload: false }); // emptied on purpose
});
