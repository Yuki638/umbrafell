# Clear-sky alert

Every afternoon the check reads the cloud forecast for Umbrafell, works out tonight's darkness and the Moon, and emails subscribers only when there are **at least three clear, dark hours in a row**. "Clear" means cloud cover ≤ 30 % and rain chance ≤ 20 % for that hour; "dark" means between astronomical dusk and dawn (nautical twilight in midsummer, when the sky never gets fully dark at 54.65° N).

The rule, the darkness and the Moon maths live in one place, [`src/lib/clearsky.js`](../src/lib/clearsky.js). The website, the GitHub Action and the n8n workflow all use it, so all three give the same answer.

> **The public demo never sends email.** The GitHub Action in this repo has `ALERT_MODE: dry-run` hard-coded, and the n8n workflow ships with `dryRun` switched on. Umbrafell is a fictional observatory, a Yuki Works concept.

## Option 1: GitHub Actions (no server)

[`.github/workflows/clear-sky-alert.yml`](../.github/workflows/clear-sky-alert.yml) runs [`clear-sky-alert.mjs`](clear-sky-alert.mjs) at 15:00 UTC every day and can be started by hand from the Actions tab. Each run writes the verdict (and, on a clear night, the full email) to the run summary.

To send real email from your own fork:

1. Create a [Resend](https://resend.com) account, verify a sending domain and make an API key.
2. In your fork, go to **Settings → Secrets and variables → Actions** and add:
   - `RESEND_API_KEY`: the key
   - `ALERT_FROM`: for example `Your Observatory <alerts@your-domain.example>`
   - `ALERT_SUBSCRIBERS`: comma-separated, opted-in addresses (or read them from your own store)
3. In the workflow, change the `env` block to:
   ```yaml
   env:
     ALERT_MODE: send
     RESEND_API_KEY: ${{ secrets.RESEND_API_KEY }}
     ALERT_FROM: ${{ secrets.ALERT_FROM }}
     ALERT_SUBSCRIBERS: ${{ secrets.ALERT_SUBSCRIBERS }}
   ```
4. Change `SITE` in `src/lib/clearsky.js` to your latitude, longitude and time zone.

The script sends only when **both** `ALERT_MODE=send` and `RESEND_API_KEY` are set. Anything else is a dry run.

Run it locally with `npm run alert` (dry run). Without `ALERT_SUBSCRIBERS` it reads [`subscribers.sample.csv`](subscribers.sample.csv), which only holds `example.com` addresses.

## Option 2: n8n

[`n8n/clear-sky-alert.json`](n8n/clear-sky-alert.json) is a ten-node workflow:

`Every afternoon (16:00 Europe/London)` → `Settings` → `Open-Meteo forecast` → `Darkness, Moon and cloud` (Code) → `Clear for 3 hours?` → `Subscribers (sample)` → `Dry run?` → `Send email` / `Log instead of sending`; a cloudy night goes to `Stay quiet tonight`.

1. In n8n: **Workflows → Import from file** and pick the JSON.
2. Open **Send email** and add SMTP credentials (any provider).
3. Replace **Subscribers (sample)** with your real list (Google Sheets, Airtable, Postgres…). It must output one item per subscriber with a `to` field, plus `subject`, `text` and `html` from the Code node.
4. In **Settings**, set `fromEmail`, then switch `dryRun` to `false` when you're ready.

The Code node holds a bundled copy of `src/lib/clearsky.js`. Don't edit it in n8n: change the source and run `npm run n8n` to rebuild the JSON.

## Tests

`npm test` runs the whole pipeline offline: the night assessment, the email text, the Action script with a mocked network (checking that it never calls the mail API in dry-run mode), and the n8n Code node executed outside n8n. It also checks the astronomy against JPL Horizons, USNO and astropy.
