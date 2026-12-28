import { test } from "node:test";
import assert from "node:assert/strict";
import { pickSleeperTab, createTradeGate } from "../../extension/src/tradeRouter";

test('picks the Sleeper league tab', () => {
  assert.equal(pickSleeperTab([{ id: 1, url: 'https://example.com' }, { id: 2, url: 'https://sleeper.com/settings' }, { id: 3, url: 'https://sleeper.com/leagues/1/team' }]), 3);
  assert.equal(pickSleeperTab([{ id: 2, url: 'https://sleeper.com/', lastAccessed: 5 }, { id: 4, url: 'https://sleeper.com/', lastAccessed: 9 }]), 4);
  assert.equal(pickSleeperTab([{ id: 2, url: 'https://sleeper.com/', active: true, lastAccessed: 1 }, { id: 4, url: 'https://sleeper.com/', lastAccessed: 9 }]), 2);
  assert.equal(pickSleeperTab([{ id: 1, url: 'https://evil.com/?https://sleeper.com/' }]), null);
  assert.equal(pickSleeperTab([{ url: 'https://sleeper.com/leagues/1' }]), null);
  assert.equal(pickSleeperTab([]), null);
});
test('only one trade action at a time', () => {
  const g = createTradeGate();
  assert.equal(g.start('a'), true);
  assert.equal(g.start('b'), false);
  g.finish('b'); // finishing someone else's request doesn't free the gate
  assert.equal(g.start('b'), false);
  g.finish('a');
  assert.equal(g.start('b'), true);
});
