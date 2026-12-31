# Trip Vote

Plan a group trip: share a link, collect everyone's budget, dates and interests, get 3 AI ideas, vote.

## Put it online

You need three free-to-create accounts: GitHub (stores the code), Vercel (runs the app) and the
Claude Console (the AI, paid per use). Button names may differ slightly from what's written here.

1. **Code:** already done. It lives in this GitHub repository.
2. **App:** at vercel.com, choose Add New > Project and import that repository. Deploy it. The first
   version won't save trips yet, because it has no database.
3. **Database:** in the Vercel project, open Storage, create a **Neon** Postgres database and connect it to
   the project. This adds `DATABASE_URL` for you. The app creates its own tables.
4. **AI key:** at platform.claude.com, add a small amount of credit, set a monthly spending limit, and create an API key.
   In Vercel, open Settings > Environment Variables and add it as `ANTHROPIC_API_KEY`.
   Paste it only there, never in the code, a chat or an email.
5. **Redeploy** from the Deployments page so the app picks up the new settings.
6. Open the project's main web address (not a "preview" address), create a trip and share its link.

Until step 4 is done, the app shows made-up trips labeled "Sample trips".

## Run it on your own computer

Install Node.js 22 or newer, then run `npm install` and `npm run dev`, and open http://localhost:3000.
It uses a small local database in `.data`. To use the real AI, copy `.env.example` to `.env.local` and add your key.

## Limits

| Setting | Normal value | Meaning |
|---|---|---|
| `AI_TRIP_LIMIT` | 3 | AI requests per trip |
| `AI_DAILY_LIMIT` | 30 | AI requests per day for the whole app (resets at midnight UTC) |

Failed AI requests don't count against a trip, but do count toward the day, because they can still cost money.
Set `AI_DAILY_LIMIT` to `0` to switch the AI off. Redeploy after changing a setting.

## How it works

- `app/` holds the screens. `app/api/` holds the web addresses the screens talk to.
- `lib/trips.ts` holds the rules: who can do what, limits, votes.
- `lib/plan.ts` checks dates and budgets with ordinary math, so "fits everyone" never relies on the AI's word.
- `lib/ai.ts` is the only file that uses the AI key.
- `lib/db.ts` is the database.

With no accounts, each browser keeps a random secret key per trip. Clearing the browser or switching devices loses it.
The trip creator can save a private link under "Use another device".

A future phone app can call the same `/api` addresses, so the server part can be reused.
Checks: `npm test` and `npm run typecheck`.
