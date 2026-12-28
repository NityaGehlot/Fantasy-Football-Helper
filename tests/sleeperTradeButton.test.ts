import { test } from "node:test";
import assert from "node:assert/strict";
import { tradeButtonState } from "../app/services/sleeperTrades";

test('trade button follows the installed extension', () => {
  assert.equal(tradeButtonState(null, false), 'hidden');
  assert.equal(tradeButtonState('1.0.0', false), 'update');
  assert.equal(tradeButtonState('1.1.0', false), 'ready');
  assert.equal(tradeButtonState('1.1.0', true), 'running');
});
