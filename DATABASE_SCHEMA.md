# Database schema

Source of truth: `supabase/migrations`.

| Table | Purpose | Visitors | Signed-in users | Writes |
|---|---|---|---|---|
| `localities` | Verified places (PostGIS point); empty until Phase 4 | read | read | server only |
| `profiles` | Display name and home locality | none | read own; edit own three fields | created by sign-up trigger |
| `user_roles` | `moderator` / `admin` | none | read own | SQL editor or server key |
| `audit_logs` | Role changes | none | admins read | database triggers only |

| `issues` | Civic problems with a PostGIS point; status per the approval workflow | approved statuses only, without `reporter_id` | same | server only until Phase 5 |

Public map queries are the functions `issues_in_bounds` and `issues_nearby`. They run with the
caller's rights, so Row Level Security still hides pending and rejected issues. Bounds wider than
60 degrees are refused.

- `profiles.home_place_ref`, `home_lat`, `home_lng`, `home_city`, `home_country_code` hold the place a
  resident picked from search results. They are private to the resident and are not written to
  `localities`, which stays reserved for verified data.
- `profiles.home_locality_text` is what the resident typed. `home_locality_id` stays empty until
  verified localities exist.
- Email addresses stay in `auth.users`.
- The `private` schema holds trigger functions and `has_role`, and is not exposed by the API.
- Other planned tables are added in the phase that needs them.
