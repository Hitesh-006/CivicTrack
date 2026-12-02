# Implementation progress

## Phase 1 — Foundation (complete)

- [x] Vite, React, TypeScript (strict)
- [x] Tailwind CSS, folder structure, routing
- [x] Environment validation and Supabase client
- [x] Unit tests, lint, production build
- [x] shadcn/ui initialised
- [x] GitHub repository created, CI passing
- [x] Connection to the Supabase project verified

## Phase 2 — Database and authentication 

- [x] Migration: PostGIS, localities, profiles, roles, audit log, Row Level Security
- [x] Register, log in, log out, email verification, password reset, protected routes, profile
- [x] Permission, unit and browser tests
- [x] Migration applied to the hosted project
- [x] Email flows checked against the hosted project

## Phase 3 — Main UI (complete)

- [x] Design system: deep-green theme, Public Sans font (self-hosted)
- [x] Landing page (no invented statistics; the road history is labelled as an example)
- [x] Public layout and signed-in app shell with phone menu
- [x] Dashboard using real profile data; other sections show honest empty states
- [x] Placeholder pages for unbuilt sections, each naming its phase
- [x] Route-level code splitting and vendor chunks (no bundle-size warning)
- [x] Browser tests at 320, 375, 768 and 1280 px; automated accessibility scan (axe)
- [x] Your visual review on a real phone

## Phase 4 — Locality search and maps (awaiting live verification)

- [x] Migration: home place on profiles, issues table (approved issues only are public), bounds and nearby queries
- [x] Geoapify place search (delayed, cached, validated) and map tiles with attribution
- [x] Leaflet map with issue markers, category and severity filters, detail panel and an accessible list of issues in view
- [x] Save a searched place as your home locality; dashboard shows real nearby issues
- [x] Database, unit and browser tests
- [ ] Migration applied to the hosted project
- [ ] Search and map checked with your real Geoapify key

## Phases 5–12

Not started.

## Known limitations

- Ward and locality boundaries are not loaded (no verified, licensed dataset chosen yet); `localities` is empty.
- No issues can be created until Phase 5; test rows must be added by hand.
- Severity and community-activity map layers, and road-segment analysis, come in later phases.
- Locality is free text at registration; a verified place is chosen on the map page.
- Browser tests mock Supabase and Geoapify; real-service behaviour is checked by hand.
- Dark mode is not styled.
