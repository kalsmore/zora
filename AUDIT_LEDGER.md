# Audit ledger — silver-vert (2026-11-29)

Read-only audit of the code in this repo plus the live Supabase project (schema `silver`). Nothing here was changed by the audit. Items marked *verified live* were checked against the running database, not just the code.

## Executive summary
The agency wall holds: all 43 `silver` tables have RLS on. 34 carry the restrictive `org_wall` policy, 7 are read-only for members of their own agency (`orgs`, `org_members`, `org_folders`, `org_items`, `org_docs`, `org_events`, `ai_proposals`; every write goes through the server), and 2 (`platform_admins`, `sched_secret`) have no policy at all, so signed-in users cannot touch them. *(An earlier version said 40 tables and 35 walled; that count was wrong.)* Deactivated staff lose database access immediately, because `my_role()` / `my_org()` read `staff.active` on every query. The weak points are around the wall, not in it: nothing proves isolation automatically, public sign-in has no throttle, platform admins have no second factor, and manager edits to clock times leave no reason.

No P0 (exploitable cross-agency data leak) was found.

## Confirmed findings

### P1-High
**F1. No automated cross-agency test. (CLOSED by PR-01: `supabase/tests/agency_wall.test.ts`, runs in `npm test` and CI.)** `supabase/rls_test.sql` (80 lines) only tests contractor-vs-manager inside ICC. There is no second agency, and `.github/workflows/ci.yml` does not run it. Outcome: a future migration can silently open one agency's data to another. Fix: a two-agency SQL test that must fail on any cross-read/write, run in CI.

**F2. [CLOSED by PR-03] No throttle on public auth actions.** `app/start/page.tsx` `signUp`, `emailLink`, `codeSignIn` (email lookups at lines 19 and 62). Principal: anonymous internet. Resource: Resend/Supabase email quota and the staff/invite email lookup. Outcome: scripted requests drain the email quota or probe which emails exist. Fix: small table-backed per-IP + per-email limiter.

**F3 [CLOSED by PR-09 MFA, pending owner enrollment on a phone]. Platform admins have no second factor.** `lib/db.ts:58-64` `platformAdmin()` checks only a row in `platform_admins`. Principal: a platform admin account (2 emails). Resource: the cross-agency `/platform` pages (staff emails, activity) and the service-role-backed actions. Outcome: one phished password exposes every agency's staff directory. Fix: require Supabase MFA (AAL2) for `platformAdmin()`.

**F4 (promoted). `silver.in_org()` ignores `staff.active`** *(verified live)*. It checks only `org_members`. Read policies on `orgs`, `org_members`, `org_folders`, `org_items`, `org_docs`, `org_events`, `ai_proposals` use it, and `lib/tenant.ts:9` reads `org_members`. `removeAccess` (settings) bans the login and sets `active=false` but does not delete the `org_members` row. Outcome: a removed owner keeps workspace read access until their token expires. Fix: delete the row on removal and make `in_org` require an active staff row.

**F5 [CLOSED by PR-04, built as columns + trigger on time_entries, not a new table].** Manager time edits are unconstrained.** `app/clock/page.tsx:49-54` `fixOut` overwrites `clock_out` with no reason, no check that it is after `clock_in`, no `is null` guard. Policy `te_mgr` lets managers update any column, including `clock_in` and GPS. The `audit` trigger keeps before/after, readable only by owners. Outcome: weak EVV defensibility. Fix: reason required, original values kept in an adjustments table, trigger blocks GPS/`clock_in` edits.

**F7 [CLOSED by PR-05, lib/redact.ts] (promoted). Error log can capture PHI.** `lib/errlog.ts:6` stores and emails up to 300 characters of the raw error message. Database errors can echo row values. Fix: strip emails, long digits and quoted values before saving.

### P2-Medium
**F6 [CLOSED by PR-06, lib/upload.ts]. Upload checks trust the client.** `app/workspace/folders/[id]/page.tsx:50-54` checks the file extension and passes the browser's `contentType`. Buckets `evidence` and `tlog` have no size or type limit; `company-docs`/`org-docs` have size only. Outcome: an agency member can store a mislabeled file. Files are private and served by signed link, so impact is limited. Fix: bucket allow-lists plus a magic-byte check.

**F8 [CLOSED by PR-05]. One failing agency stops the monthly AI review for the rest.** `app/api/org-review/route.ts:12` loops agencies with no per-agency try/catch.

**F9 [PARTLY CLOSED by PR-07: build added to CI; lint blocked until typescript-eslint supports TypeScript 7]. CI is thin.** `ci.yml` runs `tsc` and unit tests plus `npm audit`. No build, no lint (there is no lint config), no database test.

**F10 [PARTLY CLOSED: access to the legacy public tables revoked from anon/authenticated, migration 0038; tables and trigger on_auth_user_created still exist, drop needs export + owner approval]. Legacy `public` schema (checked, no leak).** 55 old CareFlow tables (66 rows in 15 tables, including 8 users, 5 employees, 1 client) share the project and are reachable through the Data API. RLS is on for all, no policy is open to everyone, and every policy requires an old-app organization membership that silver users do not have. The old sign-up trigger copies only id/email/name into `public.users`. `public.app_bootstrap()` is callable but returns only the caller's own memberships. Still: junk rows per new signup and extra surface. Export, then drop.

### P3-Low
- **F11.** `app/documents/[id]/route.ts` redirects to a signed link without a download header (the log entry was added this session).
- **F12.** `silver.log_read(text, text)` accepts any text from any signed-in user, so the audit log can be flooded with noise. Validate the label list.
- **F13 [CLOSED by PR-08 hygiene].** Stripe webhook has event ordering but no processed-events table (harmless duplicates today). Retell `call_ended` has no event-id check, so a duplicate delivery could send a second missed-call text.
- **F14.** CSP allows `'unsafe-inline'` scripts (`next.config.ts:8`).
- **F15.** About 186 `any` types and 7 `select('*')` calls.

## Rejected candidates
| Candidate | Why rejected |
|---|---|
| "Deactivated staff keep access until JWT expiry" | `my_role()`, `my_org()` check `active` on every query. Storage policies use the same functions. |
| Stripe/Retell missing signature or replay checks | Both verify HMAC with a 5-minute window (`app/api/stripe/webhook`, `lib/retell.ts`). |
| Cron endpoints use plain string compare | `lib/cron.ts` uses `timingSafeEqual`. |
| Retell tool call trusts a tenant id | The tool takes no arguments and runs for ICC only. There is no per-call binding because nothing varies by agency. |
| Webhook duplicates | Stripe writes are idempotent and ordered. Retell `call_ended` could send a duplicate missed-call text if delivered twice (P3, F13). |
| `/demo` and `/contractor-preview` exposed | `/demo` is a static component with no data access; `/contractor-preview` redirects non-managers. |
| Missing Permissions-Policy / Referrer-Policy | Both are set, plus nosniff and HSTS. |
| Authorization unit burn-down race | The app has no unit-balance logic. |
| Assistant sends client names to the AI | `lib/assistant.ts` builds the prompt from counts and binder titles only (earlier concern retired). |
| SECURITY DEFINER without search_path | All 16 set `search_path`; `anon` has no execute; internal triggers are not callable by `authenticated` (*verified live*). |
| Migrations missing from repo | Found and fixed earlier today (files 0029–0033). |
| Server action files without a guard | `workspace/subscribe` and `workspace/approvals` use `tenant()`; `/start` is public by design. |

## Migration replay (done in PR-01)
Replaying the repo's migrations from scratch failed: `agent_autonomy`, `platform_admins`, the folder-detail tables and the binder trigger had been applied live but never saved. They are restored (files `0010b`, `0012`, `0012b`, `0012c`), and the replay now produces the same tables as production (44 after the rate_hits table). `supabase/rls_test.sql` itself has still not been run.

## 2026-11-29: Track A code items closed
BE-01 (`logErr`, no message text in console), BE-19 (35 raw `admin()` sites reviewed and locked by `lib/adminscope.test.ts`; migration 0039 revoked `time_entry_edit()` execute and `platform_admins` select), BE-02 (`lib/each.ts`), QA-07 (`lib/webhooks.test.ts`, wall tests for documents/invoices/visits, claim race), BE-07 (`downloadHeaders`), BE-10 (`ENABLE_DEMO_ROUTES`). Open: lint (TS7), legacy `public` tables and sign-up trigger, OPS items.
