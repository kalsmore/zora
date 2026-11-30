# Go / No-Go scorecard

Audit date: 2026-11-29 · commit `be71942` (main) · read-only pass; no application code was changed.
Checklist: `PRODUCTION_90_CHECKLIST.md` (written for this audit; it did not exist before).
Rules: `[PASS]` only with direct evidence (file:line, live SQL, or a command that exited 0). Anything not verifiable here is `[UNVERIFIED]`. Partial credit is not counted.

## 1. Scoreboard summary

| Track | Passed / total (code + DB) | Score | Open blockers | Verdict |
|---|---|---|---|---|
| **A: Pilot (agencies 1-3, one DB, supervised AI)** | 20 / 22 | **90.9%** | 0 | **GO** for a supervised pilot (code); OPS items still `[HUMAN-VERIFY]` |
| **B: Enterprise (20+ agencies, multi-DB, autonomous AI)** | 22 / 35 | **62.9%** | 0 code blockers; 13 unbuilt Track-B items | **NO-GO** |

OPS items (11) are not scored; see section 3.

### Live command results (this run)
| Command | Result |
|---|---|
| `git ls-files tsconfig.tsbuildinfo` | no output (0 files), exit 0 |
| `npm run lint` | **exit 1**: no `lint` script, no ESLint config exists |
| `npx tsc --noEmit` | **exit 0** |
| `npm test` | **exit 0**: tests 52, pass 52, fail 0, skipped 0 (12 of these are the two-agency DB tests on replayed migrations) |
| `npm run build` | **exit 0**, compiled successfully |

## 2. Item-by-item evidence ledger

### Backend / DB
| ID | Status | Evidence | Gap |
|---|---|---|---|
| BE-01 | `[PASS]` | `logErr` in `lib/redact.ts` prints label, code and error class only; `lib/logerr.test.ts` proves no message text reaches console and scans app code for raw `.message` / `String(e)` in console calls. DB and email sinks use `redact()` (`lib/errlog.ts`). | Closed 2026-11-29. |
| BE-02 | `[PASS]` | `lib/each.ts` runs agencies one at a time with a per-agency timeout and records failures; `app/api/org-review/route.ts`; `lib/each.test.ts` uses a throwing and a hanging agency. | Closed 2026-11-29. |
| BE-03 | `[PASS]` | Live SQL: 44 `silver` tables, 0 with RLS off. 34 have the restrictive `org_id` wall. The 10 without it: `ai_proposals, org_docs, org_events, org_folders, org_items, org_members` (select-only via `silver.in_org(org_id)`); `orgs` (select via `in_org(id)`); `platform_admins, rate_hits, sched_secret` (RLS on, no policies). Isolation tests pass (`supabase/tests/agency_wall.test.ts`, 12 tests, includes a meta test that every `org_id` table is walled). | Side finding (P3): `authenticated` still holds SELECT on `silver.platform_admins` in production (returns 0 rows because RLS has no policy), but migration `0010b` revokes it. Prod/repo drift. One-line revoke. |
| BE-04 | `[PASS]` | Live SQL: 55 legacy `public` tables, all RLS on; `anon` and `authenticated` hold 0 privilege rows; 0 tables selectable by either; 0 `public` functions executable by `authenticated`. Migration `0038`. | Tables and trigger `on_auth_user_created` still exist (drop needs export + approval; not scored here). |
| BE-05 | `[PASS]` | `lib/db.ts:60-69` (`platformAdmin()` requires admin row and `aal2`, else redirects to `/platform/mfa`); callers `app/platform/page.tsx:6`, `app/platform/[id]/page.tsx:7`; only `/platform/mfa` allows AAL1 (`app/platform/mfa/page.tsx:8`). Gate rule tested in `lib/platform-mfa.test.ts`. | The redirect itself was not exercised in an automated end-to-end test. 1 of 2 platform admins has a verified factor (see OPS-09). |
| BE-06 | `[PASS]` | `lib/upload.ts:20-24` allow-list + signature check; applied at `app/workspace/folders/[id]/page.tsx:50`, `app/documents/page.tsx:16`, `app/binders/[id]/page.tsx:23`, `lib/tlog.ts:14`, `lib/agent.ts` (PDF only), `app/binders/actions.ts:31` (direct-to-storage files verified after upload, deleted if invalid). Size caps: 4 MB (folders, documents), 25 MB (binders, tlog); buckets capped at 25 MB (migration `0037`). Tests: `lib/upload.test.ts`. | None against the checklist. |
| BE-07 | `[PASS]` | `downloadHeaders()` in `lib/upload.ts` (attachment, server-chosen type, nosniff, no-store) streamed by `app/documents/[id]/route.ts`; CSV exports in `app/reports/[kind]/route.ts` send the same headers; `lib/upload.test.ts`. | Closed 2026-11-29. |
| BE-08 | `[PASS]` | Stripe: signature + 300 s window `app/api/stripe/webhook/route.ts:7-9`; out-of-order/duplicate safe via `stripe_event_at` guard `:16-19`, status updates are idempotent. Retell: signature `app/api/retell/route.ts:10`, duplicate guard on `call_id` `:13`; tool route trusts no arguments `app/api/retell/tool/route.ts:4,7`. | Retell is ICC-only, so no org binding is needed today (see BE-15). |
| BE-09 | `[PASS]` | `git ls-files tsconfig.tsbuildinfo` returned nothing; `.gitignore:5` (`*.tsbuildinfo`). | |
| BE-10 | `[PASS]` | `lib/demo.ts` `demoOn()`; `proxy.ts` and both pages answer 404 unless `ENABLE_DEMO_ROUTES=true`; pages are `force-dynamic`; entry links hidden; `lib/demo.test.ts`. | Closed 2026-11-29. |
| BE-11 | `[PASS]` | `supabase/demo/demo_load.sql:2-4` and `demo_clear.sql` raise unless `app.environment = 'demo'`. Verified in a scratch Postgres: blocked without the setting, runs with it. | |
| BE-12 | `[PASS]` | `app/start/page.tsx:16,48,64,78` call `allow()`; `lib/throttle.ts`; migration `0035`; DB tests `rate_hit ...` in `agency_wall.test.ts`. | |
| BE-13 | `[PASS]` | `supabase/migrations/202611290034_in_org_requires_active_staff.sql:4` (requires active staff); test "a removed owner loses the workspace at once" in `agency_wall.test.ts`. | |
| BE-14 | `[PASS]` | Migration `202611290036_time_entry_edit_reason.sql:15` (reason required), original times preserved, no future/negative times; test in `agency_wall.test.ts`. | |
| BE-19 | `[PASS]` | All 35 raw `admin()` sites reviewed: none takes an org id from the client; every update/delete on an agency table filters by the session org. `lib/adminscope.test.ts` locks the list so a new raw site fails CI until reviewed. `org_*` tables are unscoped inside `adminFor` by design, so those sites carry explicit `.eq('org_id', org.id)`. | Closed 2026-11-29. |
| BE-15 | `[FAIL]` | No control plane, router or fleet runner exists (`grep` for `control.` / router: none). | Not built. See path section for why this is deferred. |
| BE-16 | `[FAIL]` | No atomic unit burn-down function in `supabase/migrations`; no units logic found in `lib/` or `app/`. | Not built. |
| BE-17 | `[FAIL]` | No `client_event_id` anywhere in migrations or code. | Not built (offline clock is a separate project). |
| BE-18 | `[PASS]` | `lib/dst.test.ts`: local midnight in summer and winter, overnight shift length across spring-forward (7 h) and fall-back (9 h), evening stays on the same Minnesota day. Helpers: `lib/readiness.ts` `chicagoToISO`, `day`. The test found a real bug: on a UTC server (Vercel) `chicagoToISO` was an hour off for the hours right after a clock change; fixed with a two-pass offset, verified under UTC, Chicago and Tokyo process time zones. | Closed 2026-11-29. |

### AI
| ID | Status | Evidence | Gap |
|---|---|---|---|
| AI-01 | `[FAIL]` | `package.json` has no Inngest/Trigger.dev; work runs from pg_cron to `/api/agent`. | Not built. |
| AI-02 | `[PARTIAL]` | Per-kind autonomy modes and a never-auto list: `lib/agent.ts:119-120`; no-BAA provider block `lib/aiswitch.ts:3`; paid AI off unless `AI_ENABLED=1` `lib/aiswitch.ts:2`. | No action ledger / idempotency table, no per-agency AI rules, quiet hours and spend caps not enforced through one gate, automation is ICC-only. |
| AI-03 | `[FAIL]` | `lib/agent.ts` 33,205 B; `lib/briefing.ts` 27,813 B; `lib/commander.ts` 12,847 B. | Not split. |
| AI-04 | `[FAIL]` | No missed-clock-in state machine. | Not built. |
| AI-05 | `[PASS]` | Claim is a conditional update, `app/open-shifts/page.tsx:36` (`.is('staff_id', null)`); `supabase/tests/agency_wall.test.ts` runs two simultaneous claims and exactly one wins. | Closed 2026-11-29. |
| AI-06 | `[FAIL]` | No `verifyNoteGrounding`. | Not built. |
| AI-07 | `[FAIL]` | No inbound email handler; Retell path is outbound/briefing only. | Not built. |
| AI-08 | `[PARTIAL]` | Global env switch `AI_ENABLED` (`lib/aiswitch.ts:2`); per-kind off/ask/auto; **kill switch in `/platform`** (`app/platform/page.tsx`, `lib/aikill.ts`, closed table `silver.platform_flags`, fails closed; every AI path checks it; `lib/aikill.test.ts`). | No shadow mode, no golden eval suite in CI. |

### QA
| ID | Status | Evidence | Gap |
|---|---|---|---|
| QA-01 | `[PASS]` | `npx tsc --noEmit` exit 0. | |
| QA-02 | `[PASS]` | `npm test` exit 0: 52 tests, 52 pass, 0 skipped. | |
| QA-03 | `[FAIL]` | `npm run lint` exit 1: no script, no ESLint config. | `typescript-eslint` does not support TypeScript 7 yet (verified when installing). |
| QA-04 | `[PASS]` | `npm run build` exit 0. | |
| QA-05 | `[PARTIAL]` | `.github/workflows/ci.yml:11-14`: tsc, test, build, audit. | No lint step (see QA-03). |
| QA-06 | `[PASS]` | All migrations replay from zero on a throwaway Postgres (`supabase/tests/harness.ts`) and the two-agency isolation test runs inside `npm test`, which CI runs (`ci.yml:12`). | `supabase/rls_test.sql` itself is not run; the equivalent coverage lives in `agency_wall.test.ts`. |
| QA-07 | `[PASS]` | `lib/webhooks.test.ts` (forged, wrong-secret, tampered and replayed Stripe and Retell requests), `supabase/tests/agency_wall.test.ts` (other agency's documents, invoices and visits; one winner when two people claim a visit), plus upload, redaction, rate-limit and platform-gate tests. | Closed 2026-11-29. |
| QA-08 | `[FAIL]` | No Playwright/axe in `package.json`. | Not built; most pages need a logged-in test account. |

### Other findings from this audit (not scored)
1. P3: `authenticated` has SELECT on `silver.platform_admins` in production (see BE-03).
2. P3: `silver.time_entry_edit()` is callable through the API by `anon` and `authenticated` (Supabase advisor; trigger helper, harmless when called directly). One-line revoke.
3. Supabase advisor: leaked-password protection is disabled (see OPS-03).
4. About 186 `any` types in `app/`, `lib/`, `components/`.
5. CSP still allows inline scripts (`next.config.ts:9`).

## 3. Human-verify list (OPS, not scored)
| ID | Item | What I could see |
|---|---|---|
| OPS-01 | Signed BAAs: Supabase HIPAA add-on, Vercel HIPAA-eligible plan, Resend, Twilio, Retell, LLM provider | Nothing to verify from code. `lib/aiswitch.ts:3` blocks non-BAA AI providers by default. |
| OPS-02 | PITR enabled and one timed restore drill | Not verifiable here. |
| OPS-03 | Leaked-password protection on | Supabase advisor currently reports it **disabled**. |
| OPS-04 | `gitleaks` over full history, rotate anything found | Not run (no config or CI step). |
| OPS-05 | Alerting on 5xx, webhook failures, cron errors | Not verifiable here. |
| OPS-06 | Stripe live mode + real end-to-end sign-up (email verify -> clock-in -> note -> report) | Not verifiable here. |
| OPS-07 | Twilio A2P 10DLC and STOP sync to `sms_consent` | Not verifiable here. |
| OPS-08 | Resend SPF/DKIM/DMARC per agency; Retell caller ID | Not verifiable here. |
| OPS-09 | Second platform admin enrolled | Live SQL: 1 of 2 admins has a verified authenticator (ayubhuruse148@gmail.com has none). |
| OPS-10 | Cyber and E&O insurance | Not verifiable here. |
| OPS-11 | HIPAA-eligible hosting plan | Not verifiable here. |

## 4. Path to 90%: done for Track A

All six PRs shipped on 2026-11-29 (BE-01, BE-19, BE-02, QA-07, BE-07, BE-10). Track A is **20/22 = 90.9%** with 0 blockers. The two misses are QA-03 and QA-05 (lint), blocked because `typescript-eslint` does not support TypeScript 7 yet.

Side fixes applied with the PRs (migration `202611290039`, verified on production): `time_entry_edit()` no longer executable by anon/authenticated; `authenticated` can no longer select `platform_admins`.

Still yours (all `[HUMAN-VERIFY]`): BAAs, restore drill, enable leaked-password protection, enroll or remove the second platform admin, a real sign-up test, Stripe live mode, and set `ENABLE_DEMO_ROUTES=true` only on the separate sales deployment.

**Track B needs 32 of 35 (91.4%) and is not close: 22 now (62.9%).** The remaining items are the enterprise build (control plane router, atomic unit burn-down, offline dedupe, overnight/DST tests, durable runner, AI gate, split monoliths, missed-clock-in and shift-fill, grounded notes, voice/email safeguards, kill switch and evals, browser suite). Realistically that is five or more further PRs plus a data model decision on whether separate databases are wanted at all; I would not start it until the pilot has run.
