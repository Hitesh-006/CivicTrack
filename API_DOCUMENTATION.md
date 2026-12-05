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
- RPC `my_issues()` also returns `moderation_note` and `duplicate_of`.
- RPC `moderation_queue(p_limit)`, `moderation_history(p_limit)`, `duplicate_candidates(p_issue)`: moderators and admins
  only (error `forbidden` otherwise).
- RPC `moderate_issue(p_issue, p_decision 'approve'|'reject', p_note, p_category, p_severity, p_duplicate_of)`:
  moderators and admins; returns the new status. Errors: `forbidden`, `not_found`, `not_pending`, `own_report`,
  `reason_required`, `invalid_duplicate`, `invalid_input`.
- RPC `issue_detail(p_issue)`, `comments_for_issue(p_issue)`: anyone; public issues only.
- RPC `toggle_support(p_issue)`, `add_comment(p_issue, p_body)`, `delete_comment(p_comment)`,
  `flag_comment(p_comment, p_reason)`: signed in. Errors: `not_authenticated`, `not_found`, `own_report`, `own_comment`,
  `rate_limit`, `invalid_input`.
- RPC `flagged_comments()`, `moderate_comment(p_comment, 'hide'|'keep')`: moderators and admins.
- RPC `my_notifications()`, `unread_notification_count()`, `mark_notifications_read()`, `my_contributions()`: signed in, own data.
- RPC `issue_timeline(p_issue)`, `resolution_state(p_issue)`: anyone; public issues only; people shown by role.
- RPC `claim_resolution(p_issue, p_note, p_image_paths)`, `vote_resolution(p_issue, p_fixed)`: signed in. Errors:
  `not_authenticated`, `not_found`, `not_open`, `already_claimed`, `not_pending`, `own_claim`, `cooldown`, `rate_limit`,
  `invalid_image`, `invalid_input`.
- RPC `mark_in_progress(p_issue, p_note)`, `record_escalation(p_issue, p_authority, p_reference, p_note)`,
  `decide_resolution(p_issue, 'confirm'|'dispute'|'remove', p_note)`, `followup_queue(p_limit)`: moderators and admins.
  Errors: `forbidden`, `not_found`, `not_open`, `not_pending`, `own_claim`, `reason_required`, `invalid_input`.
- `moderate_issue` also fails with `invalid_duplicate` when the original is RESOLVED (approve it instead: it becomes a recurrence).
- Storage bucket `issue-images`: upload to `<random uuid>/<random uuid>.<webp|jpg|png>`; owners read through signed URLs.
- Cloudflare Turnstile (external, optional): script loaded from challenges.cloudflare.com on sign-in pages only.
- `GET /auth/v1/health` for the setup check.
- Geoapify (external): address autocomplete and map tiles, called from the browser with the restricted key.
