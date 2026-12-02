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

## Phases 3–12

Not started.

## Known limitations

- Locality is free text until Phase 4; ward selection is not offered.
- Trust levels are not implemented.
- Browser tests mock Supabase.
- The JavaScript bundle is over 500 kB; code splitting is planned for Phase 3.
