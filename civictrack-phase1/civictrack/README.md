# CivicTrack

From reporting civic problems to understanding neighbourhood health.

**Status:** Phase 1 (foundation). No user-facing features yet. See IMPLEMENTATION_PROGRESS.md.

## Run locally

Requires Node.js 22.22 or newer.

    npm install
    cp .env.example .env.local     # Windows PowerShell: Copy-Item .env.example .env.local
    npm run dev

The app runs without Supabase values and shows what is missing.

## Configure Supabase

1. Create a project at supabase.com (Free plan). For Indian users, pick the Mumbai region if offered.
2. In Project Settings > API Keys, copy the **publishable** key. Copy the project URL.
3. Put both in `.env.local`. Never use a secret or service_role key.
4. Restart `npm run dev`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run check` | Lint, unit tests, type check and production build |
| `npm run preview` | Serve the production build |

## UI components (manual step, not yet done)

    npx shadcn@latest init -t vite -b radix -p nova

Review the diff (it edits `src/index.css`), then run `npm run check`.

## Migrations and deployment

No migrations yet (Phase 2). Deployment is Phase 12.
