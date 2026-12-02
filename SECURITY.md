# Security

## In place

- Secrets: `.env` files are ignored; secret/service-role keys are rejected.
- Row Level Security on every application table, with explicit minimal grants (tested).
- Roles are stored apart from profiles; users cannot write them (tested).
- Role changes are audited; API roles and the server key cannot edit the log.
- Sign-up metadata is bounded and never used for authorisation.
- Email confirmation and password reset use the PKCE flow.
- Post-login redirects are limited to in-app paths.

## Limits

- Route guards and the reset-page check are interface behaviour. The database and Supabase Auth
  are the enforcement points; a signed-in session can call the password API directly.
- Permission tests use a local stand-in for Supabase, not the hosted project.
- Project owners can bypass these rules from the dashboard.

## Not yet in place

CAPTCHA (Turnstile), application rate limits, abuse reporting, upload rules and account deletion.
Do not open public registration yet.
