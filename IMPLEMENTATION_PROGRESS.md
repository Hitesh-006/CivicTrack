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

## Phase 3 — Main UI (awaiting your review)

- [x] Design system: deep-green theme, Public Sans font (self-hosted)
- [x] Landing page (no invented statistics; the road history is labelled as an example)
- [x] Public layout and signed-in app shell with phone menu
- [x] Dashboard using real profile data; other sections show honest empty states
- [x] Placeholder pages for unbuilt sections, each naming its phase
- [x] Route-level code splitting and vendor chunks (no bundle-size warning)
- [x] Browser tests at 320, 375, 768 and 1280 px; automated accessibility scan (axe)
- [ ] Your visual review on a real phone

## Phases 4–12

Not started.

## Known limitations

- Locality is free text until Phase 4; ward selection is not offered.
- Trust levels are not implemented.
- Browser tests mock Supabase.
- Automated accessibility scans do not replace testing with a screen reader and keyboard.
- Dark mode is not styled.
