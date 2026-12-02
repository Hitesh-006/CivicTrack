# Architecture

Browser (React + Vite) -> Supabase (Auth, Postgres/PostGIS, Storage, Edge Functions).
No separate backend server unless a custom ML model later requires one.

## Folders

- `src/app` — routing, public layout, signed-in shell and navigation list
- `src/pages` — one component per route
- `src/features` — feature modules (auth, issues, map, ...); database calls live here, not in UI
- `src/components` — shared UI
- `src/lib` — environment, Supabase client, shared logic
- `supabase/migrations` — database schema history
- `supabase/tests` — permission tests on an in-process Postgres (PGlite) with PostGIS
- `e2e` — Playwright browser tests

## Decisions

- Supabase client is `null` until environment variables validate, so setup errors are visible.
- A secret key in a `VITE_` variable stops the dev server and the build.
- Linting uses Oxlint, the current Vite template default.
- Health checks report `unknown` when a result cannot be established.
