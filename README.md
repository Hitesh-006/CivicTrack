# CivicTrack

From reporting civic problems to understanding neighbourhood health.

**Status:** Phase 9 (neighbourhood and surveys). My neighbourhood shows a Civic Health Index worked out from public reports around your home place, with the formula on the page; moderators run short area surveys with anonymous totals. Earlier: Phase 8 (verified resolution). Residents report issues; moderators review them; neighbours support and comment on the public issue page. An issue is marked resolved only after neighbours confirm an "after" photo, problems that come back are linked to the earlier fix, and each issue has a public history including escalations recorded by moderators. See IMPLEMENTATION_PROGRESS.md.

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
    npx supabase@3.4.0 db push --remote --dry-run    # shows what will be applied
    npx supabase@3.4.0 db push --remote

Do not edit a migration after it has been pushed; add a new one.
If PostGIS was already enabled outside the `extensions` schema, the first migration fails:
disable it under Database > Extensions (only if nothing uses it) and push again.

## Map and place search (Geoapify)

1. Create a free account at geoapify.com, make a project and copy its API key.
2. Put it in `.env.local` as `VITE_GEOAPIFY_API_KEY=...` and restart `npm run dev`.
3. In the Geoapify dashboard, restrict the key to your site's allowed origins
   (`http://localhost:5173` for now; add your deployed address later).
   Anyone using the site can see this key, so the restriction is what protects your free quota.

The free plan gives about 3,000 credits a day. Search waits for a pause in typing, needs 3 letters
and caches results to save them. Map tiles are loaded from Geoapify with the required attribution.

## Trying the map with sample data

No issues exist until Phase 5. To see markers, add approved test issues in the Supabase SQL Editor
(delete them afterwards):

    insert into public.issues (category, title, location, severity, status)
    values ('pothole', 'Test pothole near Jayanagar', st_setsrid(st_makepoint(77.593, 12.925), 4326)::geography, 3, 'APPROVED');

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

Use `'moderator'` instead of `'admin'` for someone who should only review reports. After signing in
again (or reloading), a **Moderation** link appears in the sidebar. Moderators cannot review their
own reports, so test with a second account. To remove a role:

    delete from public.user_roles
    where role = 'moderator' and user_id = (select id from auth.users where email = 'them@example.com');

## Tests

    npm run check                       # lint, unit and permission tests, build
    npx playwright install chromium     # once
    npm run test:e2e                    # browser tests against a mocked Supabase

Check by hand after setup: register, confirm by email, log in, reload, edit profile,
log out, resend confirmation, reset password. Open email links in the same browser.

## Deployment

Planned for Phase 12.

## Reporting issues and photos (Phase 5)

Keep Supabase's anonymous sign-ins turned off. Reports are sent through the `submit_issue` database function, never by writing to the table. They
start as `PENDING_REVIEW`, are visible only to their author, and are limited to 5 per day and 10
waiting for review. Photos are resized in the browser (which also removes GPS data) and stored in
the private `issue-images` bucket. The migration creates the bucket; no dashboard steps are needed.

To approve a report by hand until Phase 6 (Supabase dashboard > SQL editor):

    update public.issues set status = 'APPROVED' where id = '<report id>';

## Optional: Cloudflare Turnstile (bot check)

Without it the app works as before. To switch it on:

1. Cloudflare dashboard > Turnstile > Add widget. Add `localhost` and your deployed host. Choose "Managed".
2. Put the **site key** in `.env.local` as `VITE_TURNSTILE_SITE_KEY=...`.
3. Supabase dashboard > Authentication > Attack Protection > enable CAPTCHA, provider Turnstile, and
   paste the **secret key** there. The secret never goes in this repository or in `.env` files.

Turn on both together: if only Supabase enforces it, sign-in forms cannot succeed.


## Languages

CivicTrack is available in English, Kannada, Hindi, Tamil, Telugu, Malayalam, Marathi and Bengali. The language picker is in the header (public pages) and the sidebar (signed-in pages). The choice is remembered in the browser; otherwise the browser's language is used, then English.

**Translation status.** English is the source. The other seven were written by an AI model and have **not** been checked by native speakers, so the app shows a notice on those languages. Before a public launch, have a native speaker go through each file in `src/i18n/locales/` and then set `reviewed: true` for that language in `src/i18n/languages.ts` (this removes the notice).

**Adding or fixing wording.** All screen text lives in `src/i18n/locales/<code>.json`. Edit `en.json` first, then the other files. `npm test` fails if any language is missing a key, has an empty string, or changes a `{{placeholder}}` or `<tag>`, and if code uses a key that English does not define.

**Adding a language.** Add `<code>.json` (same keys as `en.json`), add an entry to `languages` in `src/i18n/languages.ts` (with a Noto Sans font from `@fontsource-variable/...` for non-Latin scripts) and add the code to `LanguageCode`. The tests then check it automatically.

Numbers and dates use Latin digits in every language so coordinates and counts stay unambiguous.
