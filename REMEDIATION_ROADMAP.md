# Remediation roadmap

One PR per session. For each P1/P2 fix: write the failing test, commit it, then fix. Verify with `npx tsc --noEmit` and `npm test`; add the SQL test command where a migration is touched.

Status: `[ ]` open, `[DONE]` merged.

- [DONE] **PR-01 Cross-agency isolation test (F1, F9)**. Delivered as `supabase/tests/agency_wall.test.ts` (PGlite, runs inside `npm test` and CI, never touches production), replay harness `supabase/tests/harness.ts`, and 5 restored migrations. 8 tests pass; removing a wall policy makes the test fail. Original plan: Files: `supabase/tests/agency_wall.sql` (two agencies, A cannot read/update/insert into B across clients, shifts, time_entries, documents, storage paths; deactivated staff see nothing), `.github/workflows/ci.yml` (Postgres job that replays migrations, then runs the test). Risk: legacy `public` migrations are not in the repo, so first check the replay; if it fails, export a baseline snapshot. ~200 lines.
- [x] **[DONE] Throttle public auth (F2)**, built as PR-03 branch (`lib/throttle.ts`, migration 0035, ip 30 and per-email limits per 10 minutes, fails open if the counter errors). Files: migration `rate_hits` table, `lib/ratelimit.ts` + `lib/ratelimit.test.ts`, `app/start/page.tsx` (call before signUp/emailLink/codeSignIn). Test first: the 6th request in a minute from one address is refused. ~150 lines.
- [x] **[BUILT, owner must enroll a phone] Platform admin MFA (F3)** (P1). Files: `lib/db.ts` `platformAdmin()`, small MFA enroll/verify page. Test first: AAL1 session is redirected. Needs your phone to enroll. ~150 lines.
- [DONE] **PR-04 Active-membership workspace access (F4, now P1)** (built as PR-02: `in_org()` now requires active staff in the same agency; test in agency_wall.test.ts). Session kill: the ban already stops token refresh; `auth.admin.signOut` needs the user's JWT, not the id, and RLS already blocks the old token. Original plan: Files: migration (`in_org` requires active staff; backfill), `app/settings/page.tsx` removeAccess deletes `org_members` row. SQL test first: deactivated owner reads 0 rows from `org_folders`. ~80 lines.
- [x] **[DONE as PR-04] EVV adjustments (F5)**: reason required, original times kept, no future or negative times (migration 0036). Files: migration `visit_adjustments` (append-only, org-walled) and trigger blocking manager edits of `clock_in` / GPS; `app/clock/page.tsx` fixOut requires a reason and writes an adjustment. Test first: edit without reason refused, original values preserved. ~200 lines.
- [x] **[DONE] PR-06 Upload hardening (F6)**. Files: `lib/upload.ts` (extension allow-list + magic-byte check) with tests, bucket limits migration. ~150 lines.
- [x] **[DONE as PR-05] Error redaction (F7, now P1) and cron isolation (F8)**. Files: `lib/errlog.ts` redaction + test, `app/api/org-review/route.ts` per-agency try/catch. ~80 lines.
- [x] **[DONE, build only] PR-07 CI gate (F9)**: `npm run build` runs in CI. Lint deferred: typescript-eslint does not support TS 7 yet. Files: add ESLint config and `npm run lint`, add `npm run build` to CI. Do last so it does not block the PRs above. ~100 lines.
- [~] **PR-08 hygiene DONE (demo SQL guard, forced document download, Retell duplicate guard). Still open in this item: drop legacy `public` tables (needs approval), CSP nonce. PR-09 Cleanup (F10-F15)**. Legacy `public` access revoked (done, 0038). Still to do: export, then drop trigger + tables (needs approval) (needs your approval, export first); validate `log_read` labels; add download header; CSP nonce later.

## Outside the code
Supabase Pro and BAA; BAAs with Resend, Twilio and the AI/phone vendors; leaked-password protection; backup restore drill; one real signup test of email verification; Stripe live mode.

- [x] **[DONE] Track A PRs A-F (2026-11-29):** console redaction, admin() audit plus grant revokes, org-review timeouts, trust-boundary tests, explicit download headers, demo gating. Scorecard: 20/22 = 90.9%, 0 blockers.
