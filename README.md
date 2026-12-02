# CivicTrack

From reporting civic problems to understanding neighbourhood health.

**Status:** Phase 3 (main interface). Landing page, app shell and navigation are built; most sections are placeholders. See IMPLEMENTATION_PROGRESS.md.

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

## UI components 

    shadcn/ui is initialised. Components are in src/components/ui

Review the diff (it edits `src/index.css`), then run `npm run check`.

## Database migrations

    npx supabase init                 # once; creates supabase/config.toml (commit it)
    npx supabase login
    npx supabase link --project-ref <your-project-ref>
    npx supabase db push --dry-run    # shows what will be applied
    npx supabase db push

Do not edit a migration after it has been pushed; add a new one.
If PostGIS was already enabled outside the `extensions` schema, the first migration fails:
disable it under Database > Extensions (only if nothing uses it) and push again.

## Authentication settings (Supabase dashboard)

- Authentication > URL Configuration: Site URL `http://localhost:5173`; add redirect URLs
  `http://localhost:5173/auth/callback` and `http://localhost:5173/reset-password`.
- Email provider: keep "Confirm email" on, set minimum password length to 8,
  and turn on "Secure password change" if offered.
- The built-in email service only reaches your Supabase team members, about 2 emails per hour.

## Granting a role

Run in the SQL Editor (never from the app). The change is written to `audit_logs`.

    insert into public.user_roles (user_id, role)
    select id, 'admin' from auth.users where email = 'you@example.com';

## Tests

    npm run check                       # lint, unit and permission tests, build
    npx playwright install chromium     # once
    npm run test:e2e                    # browser tests against a mocked Supabase

Check by hand after setup: register, confirm by email, log in, reload, edit profile,
log out, resend confirmation, reset password. Open email links in the same browser.

## Deployment

Planned for Phase 12.
