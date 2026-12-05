# Implementation progress

## Phase 1 — Foundation (complete)

- [x] Vite, React, TypeScript (strict)
- [x] Tailwind CSS, folder structure, routing
- [x] Environment validation and Supabase client
- [x] Unit tests, lint, production build
- [x] shadcn/ui initialised
- [x] GitHub repository created, CI passing
- [x] Connection to the Supabase project verified

## Phase 2 — Database and authentication 

- [x] Migration: PostGIS, localities, profiles, roles, audit log, Row Level Security
- [x] Register, log in, log out, email verification, password reset, protected routes, profile
- [x] Permission, unit and browser tests
- [x] Migration applied to the hosted project
- [x] Email flows checked against the hosted project

## Phase 3 — Main UI (complete)

- [x] Design system: deep-green theme, Public Sans font (self-hosted)
- [x] Landing page (no invented statistics; the road history is labelled as an example)
- [x] Public layout and signed-in app shell with phone menu
- [x] Dashboard using real profile data; other sections show honest empty states
- [x] Placeholder pages for unbuilt sections, each naming its phase
- [x] Route-level code splitting and vendor chunks (no bundle-size warning)
- [x] Browser tests at 320, 375, 768 and 1280 px; automated accessibility scan (axe)
- [x] Your visual review on a real phone

## Phase 4 — Locality search and maps (complete)

- [x] Migration: home place on profiles, issues table (approved issues only are public), bounds and nearby queries
- [x] Geoapify place search (delayed, cached, validated) and map tiles with attribution
- [x] Leaflet map with issue markers, category and severity filters, detail panel and an accessible list of issues in view
- [x] Save a searched place as your home locality; dashboard shows real nearby issues
- [x] Database, unit and browser tests
- [x] Migration applied to the hosted project
- [x] Search and map checked with your real Geoapify key

## Phase 5 — Issue reporting (complete)

- [x] Migration: `issue_images`, private `issue-images` bucket (2 MB, JPEG/PNG/WebP), storage policies, `submit_issue`, `my_issues`
- [x] Reports always start `PENDING_REVIEW`; direct inserts stay denied; limits of 5 a day, 10 pending, 4 photos, 30 uploads a day
- [x] Report form with validation, map pin (click, drag), place search, current location and typed coordinates
- [x] Photo resize and EXIF/GPS removal in the browser, file-signature check, preview and removal
- [x] My reports page and dashboard section with real data and honest empty and error states
- [x] Optional Cloudflare Turnstile on register, login, resend and password reset
- [x] Database tests with deliberate-break checks, unit tests, browser tests and accessibility scans
- [x] Migration applied to the hosted project and a real report, photo and approval checked by you

## Languages (added after Phase 5)

- [x] i18next with lazy-loaded language files; English, Kannada, Hindi, Tamil, Telugu, Malayalam, Marathi, Bengali
- [x] Language picker, saved choice, `<html lang>`, per-script fonts loaded on demand
- [x] Completeness tests (same keys, placeholders and tags in every language; every key used in code exists)
- [x] Browser tests for switching, persistence and no horizontal overflow in each language
- [x] Native-speaker review of the seven non-English files (they are AI-written; the app says so on screen)

## Phase 6 — Moderation (complete)

- [x] `moderate_issue()` is the only way a report leaves pending review: approve (with category/severity correction) or reject with a reason shown to the reporter
- [x] Reports decided once only (row lock); moderators cannot judge their own reports
- [x] Queue with photos, reporter history, landmark note and location link; reports rated 4–5 shown first
- [x] Duplicate check: public reports within 150 m; a rejected duplicate links to its original (must be public and within 500 m)
- [x] Every decision written to `audit_logs`; recent-decisions tab
- [x] Reporters see the moderator's note and duplicate notice on My reports
- [x] Moderation link shown only to moderators and admins; the database checks the role on every call
- [x] 12 database tests, 7 deliberate-break checks caught; 6 browser tests; all 8 languages
- [x] Migration applied to the hosted project; approve and reject checked by you with two accounts

## Phase 7 — Community participation (complete)

- [x] Public issue page `/issues/:id` with photos, status and comments; reporter identity never shown
- [x] Supports: one per account, can be withdrawn, not on your own report, 100 a day
- [x] Comments: 2–1000 characters, 20 a day, authors delete their own; author display name shown
- [x] Flagging comments (four reasons); moderators hide or keep them in a "Flagged comments" tab; logged in `audit_logs`
- [x] In-app notifications from database triggers: report approved/rejected, new comments on your report, your comment hidden; unread badge in the sidebar
- [x] Contribution counts and five badges on the profile, from verified work only
- [x] 14 database tests, 12 deliberate-break checks caught; 7 browser tests; all 8 languages
- [x] Migration applied to the hosted project; checked by you with two accounts

## Phase 8 — Verified resolution, recurrence and escalation history (awaiting live verification)

- [x] Any signed-in resident can mark an open issue as fixed with 1–4 "after" photos (5 claims a day; a week's wait after a claim on that issue is turned down)
- [x] Neighbours answer "fixed / still there": 3 confirmations resolve it (1 when the reporter or a moderator made the claim), with no more than half as many "still there"; the reporter's answer settles it; 3 "still there" send it back to its previous status
- [x] Moderators can confirm, dispute or remove a claim with a public reason; removing hides its photos
- [x] Moderators record "work started" and escalations (authority and complaint number). CivicTrack does not contact any authority itself
- [x] Recurrence: a report approved within 50 m of a same-category issue resolved in the last year becomes RECURRING and both issues link to each other; such a report cannot be rejected as a duplicate of the fixed one
- [x] Public history on each issue page (people shown only by role), days open, overdue after 30 days, times the problem came back; "Report it again" opens the report form at the same spot
- [x] Moderation "Follow-up" tab: open issues, longest without action first
- [x] Six new notification types for the reporter and supporters; two new badges (Fix spotter, Trusted verifier)
- [x] 14 database tests, 20 deliberate-break checks caught; 10 browser tests; all 8 languages
- [ ] Migration applied to the hosted project; checked by you with three accounts

## Phase 9 — My neighbourhood and surveys (awaiting live verification)

- [x] My neighbourhood page for a 0.5 / 1 / 2 / 5 km circle around your home place
- [x] Civic Health Index (0–100) from public issues of the last 180 days: fix rate 40 %, fix speed 20 %, backlog 25 %, problems not coming back 15 %; parts with no data are left out; no score below 5 published issues; the formula is explained on the page
- [x] Six-month chart of issues published and fixes confirmed, with a table view; open issues by category; issues waiting longest
- [x] Surveys: moderators create up to 5 questions (rating 1–5 or one choice) for a circle, open 1–60 days, and can close early (10 new surveys a day)
- [x] Residents whose home place is inside answer once; every question required; answers stored without the person's id
- [x] Results only as totals, only after 5 answers, only to people who answered (or after closing) and moderators
- [x] "Supported by 1 resident" wording fixed
- [x] 12 database tests, 18 deliberate-break checks caught; 6 browser tests; unit tests for survey drafts; all 8 languages
- [ ] Migration applied to the hosted project; checked by you

## Phases 10–12

Not started.

## Known limitations

- The neighbourhood is a circle around the home place, not a ward: ward boundaries are not loaded yet. Survey eligibility uses the home place people enter; it cannot be verified.
- The Civic Health Index measures how reported problems get fixed, not how many problems exist; areas with few CivicTrack users show "not enough reports".
- "After" photos are public as soon as a claim is made, before anyone checks them; moderators can remove a claim and its photos. Location of a claim photo is not verified (EXIF is stripped for privacy).
- Recurrence uses distance and category only (50 m, one year); road-segment matching comes with the road-segment analysis phase.
- Escalations are records of complaints filed elsewhere; there is no integration with BBMP Sahaaya or other systems.
- Ward and locality boundaries are not loaded (no verified, licensed dataset chosen yet); `localities` is empty.
- Roles are granted with SQL (see README); there is no role-management screen yet.
- A rejected report cannot be appealed or edited; the resident can submit a corrected report.
- Photos that were uploaded but never attached to a report (for example, the tab closed mid-submit) remain until a cleanup job exists; they count toward the 30 uploads a day.
- No reverse geocoding: the landmark note is typed or taken from a search result. It is not shown publicly yet.
- Upload-then-delete churn and orphan photos need a cleanup job and byte quota (planned for the deployment phase).
- A report cannot be edited or withdrawn by its author yet.
- Report limits are checked in the database; Turnstile is the only protection against automated sign-ups until Supabase Auth limits are tuned.
- Severity and community-activity map layers, and road-segment analysis, come in later phases.
- Locality is free text at registration; a verified place is chosen on the map page.
- Browser tests mock Supabase and Geoapify; real-service behaviour is checked by hand.
- Dark mode is not styled.
