Automation & Integration Notes

## What now runs without you

The API starts a scheduler loop on boot (`services/workers/automationLoop.js`).
Each run does, in order:

1. Clean up stale AI queue rows.
2. Generate the weekly package (5 articles, Monday–Friday) when it is missing.
3. Auto-publish due queued articles that pass the publishing gate.
4. Sync recent Twitch VODs and poll the channel.
5. Process the social queue (Facebook) when credentials are configured.

Publishing is unattended: a queued item scheduled for today or earlier is
checked by `services/ai/autoPublishPolicy.js` and, if it passes, promoted and
published through the existing `publisherService` (duplicate checks, atomic
claim, image, slug, social post). Items that fail the gate are marked
`rejected`; items that fail mid-publish are marked `failed`. Both stay visible
in the admin AI Content Studio.

The gate rejects anything that is too short, missing a scheduled date, not
`pending`, or looks like development/test material (`[DEV]`, `[TEST]`,
"development mode", "lorem ipsum", placeholders).

## Environment variables

Required for the existing integrations:

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — database access
- `OPENAI_API_KEY` — AI generation (with `PULSEAI_MODE=production`)
- `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` — Twitch Helix API
- `TWITCH_CHANNEL` — poller channel (defaults to Veiltactician)
- `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN` — Facebook page posting
- `AMAZON_AFFILIATE_TAG` — affiliate tag appended to Amazon links
- `PRINTFUL_API_KEY` — Printful P.O.D. integration (optional)

Automation controls:

| Variable | Default | Purpose |
| --- | --- | --- |
| `AUTOMATION_ENABLED` | `true` | Set `false` to stop the in-process loop |
| `AUTOMATION_INTERVAL_MINUTES` | `60` | Run interval, minimum 5 |
| `AUTOMATION_INITIAL_DELAY_SECONDS` | `60` | Delay before the first run |
| `AI_AUTO_PUBLISH` | `true` | Set `false` to return to approval-only publishing |
| `AI_AUTO_PUBLISH_BATCH` | `5` | Max articles published per run (max 20) |
| `AI_AUTO_PUBLISH_MAX_AGE_DAYS` | `7` | Older due items are rejected instead of published |
| `AUTOMATION_TOKEN` | — | Shared secret for `POST /api/automation/run` |

## Manual trigger and health

```bash
# Run one cycle now (no admin session needed)
curl -X POST https://pulseplay-api-yubf.onrender.com/api/automation/run \
  -H "x-automation-token: $AUTOMATION_TOKEN"

# Last run, errors, and whether auto-publish is on
curl https://pulseplay-api-yubf.onrender.com/api/automation/status \
  -H "x-automation-token: $AUTOMATION_TOKEN"
```

`.github/workflows/pulseplay-automation.yml` calls the same endpoint hourly as a
second trigger (so content still moves if the API has spun down). It skips
cleanly until the repository secret `PULSEPLAY_AUTOMATION_TOKEN` is set to the
same value as the API's `AUTOMATION_TOKEN`.

## Running the scheduler by hand

```bash
cd PulsePlay-api
npm run scheduler
```

## Still manual

- `POST /api/news/refresh-ai` (the news desk refresh) is still an admin action.
- Clip rendering in the AI Stream Clip Studio is queued manually by design.
