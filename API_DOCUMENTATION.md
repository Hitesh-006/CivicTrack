# API documentation

No custom APIs. The app uses Supabase's client library:

- Auth: sign up, sign in, sign out, resend confirmation, password reset and update.
- `profiles`: select and update own row.
- `user_roles`: select own rows.
- RPC `issues_in_bounds(min_lng, min_lat, max_lng, max_lat, categories, min_severity, max_rows)`:
  approved issues in a map window (newest first, at most 500).
- RPC `issues_nearby(center_lat, center_lng, radius_m, categories, min_severity, max_rows)`:
  approved issues within 50 m to 25 km, nearest first, with `distance_m`.
- RPC `submit_issue(p_category, p_title, p_description, p_lat, p_lng, p_severity, p_place_label, p_image_paths)`:
  signed-in only; returns the new report id. Errors: `invalid_input`, `invalid_image`, `rate_limit`, `too_many_pending`.
- RPC `my_issues()`: signed-in only; the caller's own reports (newest first, at most 200) with `image_paths`.
- Storage bucket `issue-images`: upload to `<random uuid>/<random uuid>.<webp|jpg|png>`; owners read through signed URLs.
- Cloudflare Turnstile (external, optional): script loaded from challenges.cloudflare.com on sign-in pages only.
- `GET /auth/v1/health` for the setup check.
- Geoapify (external): address autocomplete and map tiles, called from the browser with the restricted key.
