# Setting up push notifications

FF Helper sends two browser notifications, even when the app's tab is closed:

- **Lineup check**, about 90 minutes before each kickoff, when your lineup needs a swap or a
  starter can't play.
- **New trade idea**, when the trade agent finds a trade it hasn't shown you before (never
  between 10pm and 8am US Eastern, and never after your league's trade deadline).

A GitHub Actions job (`.github/workflows/push-notifications.yml`) sends them. The free service
[cron-job.org](https://cron-job.org) starts that job on time, because GitHub's own schedules can
run hours late. You set this up once; it takes about 15 minutes.

## 1. Make the notification keys

On your computer, in the project folder:

```bash
npx web-push generate-vapid-keys
```

It prints a **Public Key** and a **Private Key**. Keep the window open for step 3.

## 2. Get the Firebase key

1. Open the [Firebase console](https://console.firebase.google.com), pick the FF Helper project.
2. ⚙️ **Project settings** → **Service accounts** → **Generate new private key** → **Generate key**.
   A `.json` file downloads. Treat it like a password: never commit it or share it.

## 3. Add four GitHub secrets

On GitHub: the repository → **Settings** → **Secrets and variables** → **Actions** →
**New repository secret**, four times:

| Name | Value |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | the whole contents of the `.json` file from step 2 |
| `VAPID_PUBLIC_KEY` | the Public Key from step 1 |
| `VAPID_PRIVATE_KEY` | the Private Key from step 1 |
| `VAPID_SUBJECT` | `mailto:` followed by an email address you read, e.g. `mailto:you@example.com` |

Then delete the downloaded `.json` file.

## 4. Rebuild the app

The web app needs the public key too. On GitHub: **Actions** → **Deploy to GitHub Pages** →
**Run workflow**. (Any push to `main` does the same.)

## 5. Make a GitHub token for cron-job.org

1. GitHub → your profile picture → **Settings** → **Developer settings** →
   **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Name: `FF Helper notifications`. Expiration: up to 1 year (put a reminder in your calendar).
3. **Repository access**: *Only select repositories* → `Fantasy-Football-Helper`.
4. **Permissions** → **Repository permissions** → **Actions**: *Read and write*. Nothing else.
5. **Generate token** and copy it (it starts with `github_pat_`).

This token can only start and read this repository's workflows.

## 6. Create the three cron-job.org jobs

Sign up at [cron-job.org](https://cron-job.org) (free), then **Create cronjob** three times.

All three jobs use:

- **URL**: `https://api.github.com/repos/NityaGehlot/Fantasy-Football-Helper/actions/workflows/push-notifications.yml/dispatches`
- **Advanced** → **Request method**: `POST`
- **Advanced** → **Headers**:
  - `Authorization`: `Bearer ` followed by the token from step 5
  - `Accept`: `application/vnd.github+json`
  - `Content-Type`: `application/json`
- **Advanced** → **Time zone**: `America/New_York`

| Job | Schedule | Request body |
|---|---|---|
| **FF Helper lineup check** | Every 15 minutes, every day, hours 7-22 | `{"ref":"main","inputs":{"mode":"lineup"}}` |
| **FF Helper trade ideas** | Every 6 hours | `{"ref":"main","inputs":{"mode":"trades"}}` |
| **FF Helper messages** | Every 5 minutes | `{"ref":"main","inputs":{"mode":"messages"}}` |

The lineup job runs often, but each run only sends a notification when a kickoff is 45-100
minutes away and your lineup needs something, and never twice for the same kickoff.
The messages job sends one notification per chat for messages you haven't read after
2 minutes (never for muted chats or blocked people), and removes team claims made by
people who aren't in that Sleeper league. Each run uses about a minute of GitHub Actions
time; public repositories get unlimited minutes.

Use **Test run** on each job: cron-job.org should show response **204**. On GitHub, **Actions** →
**Push notifications** shows the run; its last line looks like
`trades: 1 people, 2 teams checked, 1 notifications sent, 0 expired subscriptions removed, 0 teams skipped after errors`.

## 7. Turn them on in the app

Open FF Helper, sign in, open notifications (🔔) → settings → **Phone and desktop alerts** →
turn on, and allow notifications when the browser asks. On iPhone or iPad, first add FF Helper to
your home screen (Share → **Add to Home Screen**) and open it from there.

## If something doesn't work

- **cron-job.org shows 401 or 404**: the token is wrong, expired, or missing *Actions: Read and
  write* on this repository.
- **The workflow fails with "FIREBASE_SERVICE_ACCOUNT secret is missing"**: re-add the secret with
  the whole `.json` contents.
- **"0 people"**: nobody has turned on alerts in the app yet (step 7), or the app was built before
  step 4.
