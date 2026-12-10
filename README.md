# Kural

Kural is a Tamil-first, mobile-first news reader built with Next.js, React, Zustand, SQLite, RSS ingestion, and browser speech playback. Readers sign in with their mobile number. A session cookie keeps returning readers signed in.

## Current focus

- Mobile-first Tamil Nadu news experience.
- Tamil Nadu-only RSS filtering before articles enter the database.
- Free RSS/public feed coverage first; optional paid/API providers are disabled by default.
- PostgreSQL-backed reader accounts and sessions.
- Male/female/auto voice preference using the browser SpeechSynthesis engine.
- Client refresh every minute and a Vercel cron route for server-side feed sync.
- Optional admin dashboard for developers only, disabled in production unless explicitly enabled.

## Getting started

```bash
npm ci
npm run typecheck
npm run lint
npm run build
node --test tests/demo-otp.test.mjs
npm run dev
```

Open `http://localhost:3000`. The local development server opens in demo mode. Choose **Continue** with the prefilled mobile number **9000000000**, then enter the demo code **123456**. The demo signs in a sample reader without sending a WhatsApp message.

Vercel builds `voiceoftamilagam.vercel.app` from the `main` branch of `Dinesh-latch/voice_of_tamilagam`. To check demo sign-in and session restoration on that deployment, set `KURAL_DEMO_TEST_ORIGIN` to `https://voiceoftamilagam.vercel.app` and run `node --test tests/demo-otp.test.mjs`. [Production repository](https://github.com/Dinesh-latch/voice_of_tamilagam)

## Environment variables

For production, configure `DATABASE_URL`, an `AUTH_SECRET` of at least 32 characters, and `CRON_SECRET`. Apply the included PostgreSQL migrations with `npm run db:migrate` before starting the new version. The reader-storage migration signs out existing mobile accounts so readers can verify their number again.

Local and hosted builds use demo sign-in by default. The demo number and code open a sample reader whose session lives in a signed cookie. You can configure a private `AUTH_SECRET` of at least 32 characters to sign demo sessions.

Set `KURAL_DUMMY_AUTH=false` to use real reader accounts. Live mobile sign-in uses a WhatsApp-enabled Twilio Verify service with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` configured on the server.

## Native SQLite and Next.js runtime note

`better-sqlite3` runs in the Node.js runtime. Routes that touch SQLite use `export const runtime = "nodejs"`. On self-hosted production servers, `src/instrumentation.ts` loads the RSS scheduler inside its Node.js branch. On Vercel, the cron route runs feed sync.

If you see `Module not found: Can't resolve 'fs'` with an import trace through `better-sqlite3`, it means a server-only file was pulled into a browser/Edge bundle. Check the import trace and remove that server import from client/instrumentation code.

## News updates every 5 minutes

The browser calls `/api/news` every minute through the Zustand news store. The repository also includes `vercel.json`:

```json
{
  "crons": [
    {
      "path": "/api/cron/sync-feeds",
      "schedule": "*/5 * * * *"
    }
  ]
}
```

For Vercel deployment, keep in mind that frequent cron schedules depend on your Vercel plan. If your plan does not allow 5-minute cron jobs, use an external cron service to call `/api/cron/sync-feeds` every 5 minutes with `Authorization: Bearer <CRON_SECRET>`.

## Tamil Nadu-only filtering

RSS articles are filtered in:

```text
src/lib/rss/tn-filter.ts
```

The filter now rejects weak source-only matches and only accepts articles with strict Tamil Nadu relevance, Tamil Nadu district/city signals, or strong Tamil Nadu government/local/news terms. Other states, other countries, world news, and general national politics are rejected before insert.

## RSS source registry

Source files live in:

```text
src/lib/rss/sources/
```

The source registry is:

```text
src/lib/rss/sources/index.ts
```

The compatibility bridge is:

```text
src/lib/rss/sources.ts
```

Do not keep competing source lists. `sources.ts` should only re-export from `sources/index.ts`.

## Admin page

The admin page is not needed for normal readers. It is useful only for you/developers to check RSS health, article counts, and sync status.

Production behavior:

- `/admin` is hidden/disabled unless `NEXT_PUBLIC_ENABLE_ADMIN=true`.
- `/api/admin/stats` is disabled unless `ENABLE_ADMIN_API=true` and a bearer secret is provided.

Recommended for boss demo: keep admin disabled and show the mobile reader experience.

## Browser voice

New narration uses ElevenLabs when configured and browser speech synthesis otherwise. Available Tamil and English voices depend on the browser and operating system.

## Database and generated media

Local development uses SQLite for feed ingestion. Vercel uses SQLite as temporary ingestion workspace and PostgreSQL for serving articles, feed settings, sync coordination, admin credentials, generated narration and profile photos. Self-hosted installations can continue using a persistent SQLite volume. Development-mode admin credentials and caches are local runtime files.

## Useful scripts

```bash
npm run dev        # start development server
npm run typecheck  # TypeScript validation
npm run lint       # ESLint validation
npm run build      # production build
npm run start      # start built app
```

## Before deployment

- Do not deploy `.env` files or old shared API keys.
- Reinstall dependencies on the target OS with `npm ci`; do not copy `node_modules` between Windows/Linux/macOS.
- Keep `node_modules`, `.next`, local DB files, uploads, and generated files out of the deployment zip/repository.
- Set `CRON_SECRET` if using an external cron caller.
