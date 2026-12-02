# Security

## In place

- Secrets: `.env` files are ignored; secret/service-role keys are rejected.
- Row Level Security on every application table, with explicit minimal grants (tested).
- Roles are stored apart from profiles; users cannot write them (tested).
- Role changes are audited; API roles and the server key cannot edit the log.
- Sign-up metadata is bounded and never used for authorisation.
- Email confirmation and password reset use the PKCE flow.
- Post-login redirects are limited to in-app paths.

- Public issues expose no reporter: `reporter_id` has no grant for visitors or residents.
- Residents cannot create, edit or delete issues yet (tested).
- The Geoapify key is a browser key by design. Restrict it to your site's origins; treat it as public.
- Search results are validated before use; invalid ones are dropped.

## Limits

- Route guards and the reset-page check are interface behaviour. The database and Supabase Auth
  are the enforcement points; a signed-in session can call the password API directly.
- Permission tests use a local stand-in for Supabase, not the hosted project.
- Project owners can bypass these rules from the dashboard.

- A home place comes from the browser's search result. A resident could submit a forged place, which
  only affects their own private profile. Verified localities and wards are separate, later data.

## Not yet in place

CAPTCHA (Turnstile), application rate limits, abuse reporting, upload rules and account deletion.
Do not open public registration yet.
