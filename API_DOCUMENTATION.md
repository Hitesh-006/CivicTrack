# API documentation

No custom APIs. The app uses Supabase's client library:

- Auth: sign up, sign in, sign out, resend confirmation, password reset and update.
- `profiles`: select and update own row.
- `user_roles`: select own rows.
- RPC `issues_in_bounds(min_lng, min_lat, max_lng, max_lat, categories, min_severity, max_rows)`:
  approved issues in a map window (newest first, at most 500).
- RPC `issues_nearby(center_lat, center_lng, radius_m, categories, min_severity, max_rows)`:
  approved issues within 50 m to 25 km, nearest first, with `distance_m`.
- `GET /auth/v1/health` for the setup check.
- Geoapify (external): address autocomplete and map tiles, called from the browser with the restricted key.
