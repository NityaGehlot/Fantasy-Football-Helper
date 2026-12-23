// extension/src/app-bridge.ts
// Runs on the FF Helper web app's own pages (not Sleeper). Tells the app the extension is
// installed, and lets the app's "Connect this browser" button link it without typing a code.
// The person always confirms which account to link, so another page can't link it silently.

import { INSTALLED_ATTR, isPairRequest, pairConfirmText, PAIR_RESULT_TAG } from './messages';

document.documentElement.setAttribute(INSTALLED_ATTR, chrome.runtime.getManifest().version);

window.addEventListener('message', async event => {
  if (event.source !== window || event.origin !== location.origin || !isPairRequest(event.data)) return;
  const { code } = event.data;
  const reply = (body: Record<string, unknown>) => window.postMessage({ tag: PAIR_RESULT_TAG, ...body }, location.origin);
  // Name the account from the pairing record itself, never from what the page says.
  const peek = await chrome.runtime.sendMessage({ type: 'peek', code }).catch(() => null);
  if (!peek?.label) {
    reply({ ok: false, error: peek?.error ?? 'network' });
    return;
  }
  if (!window.confirm(pairConfirmText(peek.label, location.host))) {
    reply({ ok: false, error: 'declined' });
    return;
  }
  try {
    const r = await chrome.runtime.sendMessage({ type: 'claim', code });
    reply(r?.ok ? { ok: true, label: r.label } : { ok: false, error: r?.error ?? 'network' });
  } catch {
    reply({ ok: false, error: 'network' });
  }
});
