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

## Map

Leaflet (through react-leaflet) loads on the map page only. Place search uses Geoapify autocomplete
through TanStack Query (delay, minimum length, cache). Issues for the visible window come from the
`issues_in_bounds` database function, so filtering and distance maths happen in PostGIS.

## Decisions

- Supabase client is `null` until environment variables validate, so setup errors are visible.
- A secret key in a `VITE_` variable stops the dev server and the build.
- Linting uses Oxlint, the current Vite template default.
- Health checks report `unknown` when a result cannot be established.
