# Security

## In place (Phase 1)

- `.env` files are ignored by Git; only `.env.example` is tracked.
- Secret/service-role keys are rejected at build time and at runtime.
- CI has read-only repository permission and uses no secrets.

## Not yet in place

Authentication, Row Level Security, role handling, rate limits, CAPTCHA and upload rules.
Do not collect real user data until Phase 2 onward is implemented and tested.

## Rules

- Anything prefixed `VITE_` is public.
- Authorisation is enforced in the database or Edge Functions, never only in the UI.
- If a secret key is ever committed, revoke it in Supabase; deleting the commit is not enough.
