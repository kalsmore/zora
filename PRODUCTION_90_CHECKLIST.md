# Production 90% checklist (definition)

This file did not exist when the audit was requested. It was built from the three audits you pasted (Backend, AI, QA) and the two milestone gates in the last paste. Track A = pilot bar (agencies 1-3, one database, supervised AI). Track B = Track A plus enterprise bar (20+ agencies, multi-database, autonomous AI). OPS items are never scored.

A status is `[PASS]` only with direct evidence. `[BLOCKER]` = failing it alone is a No-Go, whatever the percentage.

## Backend / DB (BE)
| ID | Requirement | Track | Blocker |
|---|---|---|---|
| BE-01 | PHI/client details redacted on every error sink: DB writes, console logs, outbound error email | A | yes |
| BE-02 | One failing agency cannot stop the monthly review for the others (isolation, bounded run time) | A | |
| BE-03 | Every `silver` table is walled by `org_id`, or is a documented membership-read / closed table; exact list verified live | A | |
| BE-04 | Legacy `public` tables unreachable by `anon` / `authenticated` | A | |
| BE-05 | Every `/platform/**` route needs the live admin row AND `aal2` | A | |
| BE-06 | Every upload path checks file signature against extension, sets content type server-side, enforces a size cap | A | |
| BE-07 | `/documents/[id]` and `/reports/[kind]`: forced download, nosniff, no-store, `log_read` | A | |
| BE-08 | Stripe and Retell webhooks: signature, replay window, duplicate/out-of-order safe | A | |
| BE-09 | `tsconfig.tsbuildinfo` untracked and ignored | A | |
| BE-10 | `/demo` and `/contractor-preview` return 404 in production unless explicitly enabled | A | |
| BE-11 | `supabase/demo/*.sql` refuse to run outside a demo session | A | |
| BE-12 | Sign-in, sign-up, email link and code entry are rate limited | A | |
| BE-13 | A removed/deactivated owner or staff member loses access immediately | A | |
| BE-14 | Clock edits need a reason, keep original times, block future/negative times | A | |
| BE-19 | Every service-role query is scoped to one agency (`adminFor` / `mine` / `icc`), none uses a client-supplied org id | A | yes |
| BE-15 | Control plane + multi-database router + canary fleet migrations; agent/phone -> org binding verified in DB | B | |
| BE-16 | Authorization unit burn-down is atomic (no overdraw by simultaneous visits) | B | |
| BE-17 | Offline punch dedupe (`UNIQUE (org_id, client_event_id)`), device capture vs server receipt stored | B | |
| BE-18 | Overnight (midnight) and DST shift handling, tested | B | |

## AI (AI)
| ID | Requirement | Track |
|---|---|---|
| AI-01 | Durable step runner (sleep, wait for reply, retry, per-agency isolation) | B |
| AI-02 | One deterministic gate for every outbound AI action: strict schema, idempotency ledger, quiet hours, SMS consent, spend cap, off/shadow/supervised/autonomous per agency | B |
| AI-03 | AI monoliths split into testable modules (agent, briefing, commander) | B |
| AI-04 | Missed clock-in state machine (SMS, voice, supervisor escalation) | B |
| AI-05 | Shift-fill with atomic claim | B |
| AI-06 | Grounded note drafter/fixer; never signs or overwrites a signed T-Log | B |
| AI-07 | Voice/email safeguards (emergency transfer, loop guards, org resolved from DB) | B |
| AI-08 | Kill switch in `/platform`, shadow mode, golden eval suite in CI | B |

## QA (QA)
| ID | Requirement | Track | Blocker |
|---|---|---|---|
| QA-01 | `npx tsc --noEmit` exits 0 | A | |
| QA-02 | `npm test` exits 0, none skipped | A | |
| QA-03 | `npm run lint` exits 0 | A | |
| QA-04 | `npm run build` exits 0 | A | |
| QA-05 | CI runs lint, tsc, test, build, audit on every push/PR | A | |
| QA-06 | CI replays all migrations on a clean Postgres and runs the two-agency isolation test | A | |
| QA-07 | Negative tests for trust boundaries: cross-org, forged/replayed webhooks, spoofed uploads, PHI redaction, document/report access | A | |
| QA-08 | Browser suite (desktop + mobile): console clean, no 5xx, axe, overflow, tap targets, CSS budget | B | |

## Human-verified (OPS), never scored
OPS-01 signed BAAs; OPS-02 PITR + timed restore drill; OPS-03 leaked-password protection; OPS-04 `gitleaks` over full history; OPS-05 alerting (5xx, webhooks, cron); OPS-06 Stripe live + real end-to-end sign-up; OPS-07 Twilio A2P 10DLC + STOP sync; OPS-08 Resend SPF/DKIM/DMARC + Retell caller ID; OPS-09 second platform admin enrolled; OPS-10 insurance; OPS-11 HIPAA-eligible hosting plan.
