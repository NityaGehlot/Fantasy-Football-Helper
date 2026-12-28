// extension/src/content-relay.ts
// Passes trades from the page script to the extension's background worker, and trade actions you
// confirmed in FF Helper from the background worker to the page script (and the result back).
// Only accepts messages from this same page that have our tag and shape.

import { isRelayMessage } from './messages';
import { TRADE_EXEC_RESULT_TAG, TRADE_EXEC_TAG, TRADE_RELAY_TIMEOUT_MS, type TradeResult } from './tradeActions';

const EXEC_TIMEOUT_MS = TRADE_RELAY_TIMEOUT_MS;

window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin || !isRelayMessage(event.data)) return;
  chrome.runtime.sendMessage({ type: 'trades', trades: event.data.trades, seenGraphql: event.data.seenGraphql, page: location.pathname }).catch(() => undefined);
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'exec-trade') return;
  const requestId = String(msg.action?.requestId ?? '');
  let done = false;
  const finish = (r: TradeResult) => {
    if (done) return;
    done = true;
    window.removeEventListener('message', onReply);
    clearTimeout(timer);
    reply(r);
  };
  const onReply = (event: MessageEvent) => {
    const d = event.data as any;
    if (event.source !== window || event.origin !== location.origin || d?.tag !== TRADE_EXEC_RESULT_TAG || d.requestId !== requestId) return;
    finish(d.result && typeof d.result.ok === 'boolean' ? d.result : { ok: false, error: 'network' });
  };
  const timer = setTimeout(() => finish({ ok: false, error: 'timeout' }), EXEC_TIMEOUT_MS);
  window.addEventListener('message', onReply);
  window.postMessage({ tag: TRADE_EXEC_TAG, action: msg.action }, location.origin);
  return true; // reply comes later
});
