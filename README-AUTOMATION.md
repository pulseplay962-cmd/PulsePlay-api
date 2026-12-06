Automation & Integration Notes

## What now runs without you

The API starts a scheduler loop on boot (`services/workers/automationLoop.js`).
Each run does, in order:

1. Clean up stale AI queue rows.
2. Generate the weekly package (5 articles, Monday–Friday) when it is missing.
3. Refresh the news desk once a day (research → drafts), unless drafts already
   exist for today.
4. Auto-publish due queued articles that pass the publishing gate.
5. Sync recent Twitch VODs and poll the channel.
6. Process the social queue (Facebook) when credentials are configured.

Twitch highlights follow `AUTO_PUBLISH`, resolved in
`services/workers/automationSettings.js`. That module is the single source of
the default (`true`), shared by the in-process loop and `npm run scheduler`, so
both entry points behave identically. With `AUTO_PUBLISH=false` highlights are
queued for review, and the auto-publish gate deliberately leaves those `video`
rows untouched instead of rejecting them.

Publishing is unattended: a queued item scheduled for today or earlier is
checked by `services/ai/autoPublishPolicy.js` and, if it passes, promoted and
published through the existing `publisherService` (duplicate checks, atomic
claim, image, slug, social post). Items that fail the gate are marked
`rejected`; items that fail mid-publish are marked `failed`. Both stay visible
in the admin AI Content Studio.

The gate rejects anything that is too short, missing a scheduled date, in a
non-publishable status, or looking like development/test material (`[DEV]`,
`[TEST]`, "development mode", "lorem ipsum", placeholders). Weekly items queue
as `pending`; news desk items queue as `draft` and those are only eligible when
`content_type` is `news` and a `source_url` is present.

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
| `NEWS_REFRESH_ENABLED` | `true` | Set `false` to stop the daily news desk refresh |
| `AUTO_PUBLISH` | `true` | Publish Twitch highlights immediately; `false` queues them for review |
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

When a run reports phase errors (expired Facebook token, exhausted OpenAI
credit, missing Twitch credentials) that workflow opens one `automation-alert`
issue and comments on it on later failures, then fails the job so GitHub
notifies you.

## Running the scheduler by hand

```bash
cd PulsePlay-api
npm run scheduler
```

## Still manual

- Clip rendering in the AI Stream Clip Studio is queued manually by design.
- `POST /api/news/refresh-ai` remains available for an on-demand refresh with
  the admin UI; the scheduler runs the same pipeline once a day on its own.
