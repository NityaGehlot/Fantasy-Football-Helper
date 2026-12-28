# Put the backend online for free

The website (GitHub Pages) works on its own (league activity and the live scoreboard are built
in the browser from Sleeper's public data), but player stat lines, waiver and trade tools and the
chat need the backend. These steps put it on a free
host. **Nothing here costs money, and you never enter a card.**

- The server runs with no AI (`LLM_PROVIDER=none`). People who want written explanations run a
  free model on their own computer (Settings › Use AI on your computer in the app). Everyone else
  gets the app's computed answers.
- A free server sleeps after about 15 minutes with no visitors and takes about a minute to wake.
  The app pings it when it opens, shows "Waking up the server…" in the chat, and builds the live
  scoreboard in the browser meanwhile.
- Firebase stays on the free Spark plan. Don't upgrade it to Blaze.

## Option A: Render (recommended)

1. Go to <https://render.com> and sign up with **GitHub**.
2. **Don't add a payment method.** If Render asks for a card at any point, stop and use
   option B instead. Without a card, a free service that runs over its monthly limits is
   paused, never billed.
3. In the dashboard click **New › Blueprint**, pick the `Fantasy-Football-Helper` repository and
   click **Apply**. Render reads `render.yaml`: one free web service called `ffh-api`, built from
   `app/backend`, with `LLM_PROVIDER=none`.
4. Wait for the first deploy to finish (a few minutes), then copy the service's address, for
   example `https://ffh-api.onrender.com`.
5. Open that address in your browser. You should see
   `{"status":"ok","service":"ffh-api",...}`.

## Connect the website to it

1. On GitHub open the repository › **Settings › Secrets and variables › Actions › Variables**
   tab › **New repository variable**.
2. Name: `API_URL`. Value: the address from step 4, with no slash at the end. Save.
3. Go to **Actions › Deploy to GitHub Pages › Run workflow** (or push to main).
4. When it finishes, open <https://nityagehlot.github.io/Fantasy-Football-Helper/>. On the
   Fantasy tab, player stat lines load and the live scoreboard comes from the server. In the
   Assistant tab the status shows "Computed answers · Set up AI" until you set up AI on your
   computer.

## Option B: Hugging Face Spaces (no card either)

1. Sign up at <https://huggingface.co> (no card needed).
2. **New › Space**. Pick a name (for example `ffh-api`), SDK **Docker**, hardware
   **CPU basic (free)**, visibility **Public**.
3. Copy everything in `app/backend` (including its `Dockerfile`) into the Space's repository and
   push it. The Dockerfile sets `LLM_PROVIDER=none` and the port Spaces expects (7860).
4. The address is `https://<your-username>-<space-name>.hf.space`. Use it as `API_URL` above.

## Checking costs

- Render: Dashboard › Billing should show no payment method and $0.
- GitHub Pages and Actions are free for this public repository.
- Firebase console › Usage and billing should say **Spark plan**.
