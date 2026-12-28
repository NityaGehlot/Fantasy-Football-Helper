# FF Helper browser extension: privacy

**What it does.** While you have sleeper.com open, the extension looks at the trade information
Sleeper's own website loads for you and sends the pending trades to your FF Helper account, so
the FF Helper app can show and grade them. When you confirm a trade in FF Helper ("Send in
Sleeper", "Accept" or "Decline"), it sends, accepts or declines that trade for you.

**What it collects.** Only trade details: the trade's id, league id, status, which rosters are in
it, which players and draft picks move, and when it was made. Nothing else from Sleeper.

**What it never collects.** Your Sleeper password, login token, cookies, messages or any other
website.

**Sending and answering trades.** The extension sends, accepts or declines a trade only when you
confirm it in FF Helper, from your open Sleeper tab, using that tab's sign-in, which it never
saves or sends anywhere else: it stays in the Sleeper tab's memory and is gone when you close or
reload the tab. It makes no other requests to Sleeper.

**Where it goes.** To your FF Helper account in Google Firebase (Firestore). Only you can read it.
Linking uses a one-time code and an anonymous Firebase sign-in for the extension.

**Your control.** Unlink the browser in the extension or in the app (Browser extension page) to
stop it. Removing the extension stops it completely.
