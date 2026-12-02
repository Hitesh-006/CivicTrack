# Database schema

Source of truth: `supabase/migrations`.

| Table | Purpose | Visitors | Signed-in users | Writes |
|---|---|---|---|---|
| `localities` | Verified places (PostGIS point); empty until Phase 4 | read | read | server only |
| `profiles` | Display name and home locality | none | read own; edit own three fields | created by sign-up trigger |
| `user_roles` | `moderator` / `admin` | none | read own | SQL editor or server key |
| `audit_logs` | Role changes | none | admins read | database triggers only |

- `profiles.home_locality_text` is what the resident typed. `home_locality_id` stays empty until
  verified localities exist.
- Email addresses stay in `auth.users`.
- The `private` schema holds trigger functions and `has_role`, and is not exposed by the API.
- Other planned tables are added in the phase that needs them.
