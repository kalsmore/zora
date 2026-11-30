# Handover note — sign-in, e-signatures and acceptance checklist

Prepared 2026-11-30. Verification commands at the time of writing: `npx tsc --noEmit` exit 0 · `npm test` 128/128 pass · `npm run build` exit 0 · `npm audit` 0 vulnerabilities.
Related: `docs/ENVIRONMENT.md` (every variable), `docs/AUTH_DEPLOY.md` (sign-in deployment), `docs/ESIGN.md` (e-signature operation).

## 1. Acceptance checklist

Legend: **Verified** = proven by an automated test or a browser run described here · **Verified (limits)** = proven, with the stated gap · **Client action** = needs the live environment or a person.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Sign-in, sign-out, password reset; private pages refuse visitors | Verified (limits) | `lib/session.test.ts`, `lib/signin.test.ts`. Browser: `/`, `/esign`, `/settings`, `/platform`, `/workspace`, `/authorizations`, `/icc/clock`, `/auth/mfa` all redirect to sign-in without a session. Limit: the live round trip with real email is the smoke test in `docs/AUTH_DEPLOY.md`. |
| 2 | Upload, place fields, send | Verified (limits) | `checkPdfUpload` + `cleanFields` tests; DB tests for the draft/sent lock. Browser (phone + desktop): tap-to-place, drag, keyboard placement, save and send reach the server. Limit: sending to a real inbox. |
| 3 | Signer signs by drawing, typing or uploading, phone and desktop | Verified | Browser at 375 px (touch) and 1280 px (mouse): PDF renders (incl. a 90°-rotated page), drawn, typed and uploaded signatures adopted and placed, consent enforced, submission reaches the server. |
| 4 | Finished PDF with signatures in place; original unchanged | Verified | `lib/esign.test.ts` (stamping on a copy, input bytes unchanged, rotation kept, certificate page); DB: original record can never change, envelopes never deleted; fingerprint re-checked before stamping. |
| 5 | Audit trail: view, sign, change with date, time, IP | Verified | `esign_events` append-only (DB test); shown on the document page and in the PDF certificate. Views are recorded when the document is actually fetched by the signing page. |
| 6 | Links expire, can be revoked, not reusable after completion | Verified | `supabase/tests/esign.test.ts`: wrong, revoked, replaced and expired links refused; second submit refused; terminal states final. |
| 7 | Invite, reminder and completed emails from the Client's sender | Verified in code (Client action: live send) | Signing request, automatic reminders (3 days after sending; 2 days before expiry; max 2) and completion emails go through the Client's Microsoft 365 mailbox (`OWNER_MAILBOX`). The developer-domain fallback sender was removed; Resend emails require `EMAIL_FROM`. Confirm with one real send. |
| 8 | Dashboard statuses draft, sent, viewed, signed, expired | Verified | `displayStatus` test; list and document pages use it (plus "Voided"). |
| 9 | A second user cannot see or open the first user's documents | Verified (see scope) | DB tests: another agency's owner and a contractor see 0 rows of every e-signature table; signed-in users cannot write them at all. Staff routes query through `adminFor(own agency)`; unknown or other-agency ids return 404. **Scope:** documents belong to the agency, so managers of the same agency share them by design. |
| 10 | Uploads reject wrong types and oversize | Verified | `checkPdfUpload` test (renamed picture, wrong extension, empty, over 4 MB); existing `lib/upload.test.ts`; signatures must be PNG ≤ 300 KB; bucket limited to PDF/PNG, 25 MB. |
| 11 | Rate limits on sign-in and signing links | Verified | Sign-in, sign-up, link, code and reset limits (existing); signing page, document and copy routes limited per IP (120/30 per 10 min) on a separate budget; signing submit 10 per signer; limiter made atomic (DB test). |
| 12 | No secrets in code, history, logs, browser output | Verified (limits) | Pattern scan of source, docs, migrations and the browser bundle: none found; the browser receives only the Supabase URL and anon key (public by design). Weak fallback key for signed messages removed. **Limit:** repository history not available here — run `gitleaks detect` on the Client's repository. |
| 13 | Errors and logs show no document contents, signer details or stack traces | Verified | `logErr` prints label, code, class and status only (test); mailer errors routed through it; generic error and not-found pages (reference code only); internal PDF errors kept out of the UI. |
| 14 | No console errors, dead buttons or placeholder text | Verified (limits) | Browser run of all public pages, the signing page and the editor: no console errors or exceptions; every button exercised did its job; no placeholder words. **Limit:** pages that need a database login (dashboard and the other staff pages) were not run in a browser here. |
| 15 | 375 px and desktop, no sideways scrolling | Verified (limits) | Same browser run at 375 px and 1280 px: zero horizontal overflow. Same limit as 14. |
| 16 | Keyboard, focus, labels, contrast (WCAG 2.1 AA basics) | Verified (limits) | Contrast check of every visible text node: no failures. Labels and accessible names present; visible focus outline; keyboard placement of fields (arrows, Delete), signature dialog takes focus and closes with Escape; typing a signature is the keyboard path. Tap targets enlarged. Limit as 14; no screen-reader session. |
| 17 | Build and tests pass; sign-in, upload, sign, download covered | Verified (limits) | Build and 128 tests pass. Sign-in, upload checks, signing (DB) and the signed PDF are unit/DB-tested; the browser flow was run with a script not kept in the repository. No end-to-end test against a live Supabase. |
| 18 | `npm audit` clean; lockfile committed | Verified / Client action | 0 vulnerabilities; `package-lock.json` (v3, 149 packages) present. Committing is section 4. |
| 19 | Section 6 written confirmation; new packages listed | Draft below — developer to confirm | Section 2 and 3. |
| 20 | AI-written code disclosed and reviewed; third-party code listed | Disclosed below — human review required | Section 5. |
| 21 | Handover note; all work committed | This file / Client action | The working folder is not a git repository; see section 4. |
| 22 | Developer's copies deleted, confirmed in writing | Client / developer action | See section 4. |

## 2. Packages

New in this work:

| Package | Version | Purpose | Licence |
|---|---|---|---|
| pdf-lib | 1.17.1 | Writes signatures and the certificate into the finished PDF (server) | MIT |
| pdfjs-dist | 6.5.438 | Shows PDF pages in the browser for placing fields and signing (legacy build for older phones) | Apache-2.0 |

Already present (direct dependencies): next 16.4.6 (MIT), react / react-dom 19.3.1 (MIT), @supabase/supabase-js 2.119.2, @supabase/ssr 0.12.7, @supabase/server 1.9.2 (MIT), lucide-react 1.81.0 (ISC), thinking-orbs 0.3.2 (MIT), four @fontsource-variable fonts 5.3.0 (OFL-1.1). Development only: typescript 7.0.2 (Apache-2.0), tsx 4.23.15 (MIT), @electric-sql/pglite 0.6.1 (Apache-2.0), @types/* (MIT).

All 149 installed packages: MIT 83, Apache-2.0 39, LGPL-3.0-or-later 10 (+4 mixed), ISC 3, OFL-1.1 4, 0BSD 2, BSD-3-Clause 1, MIT AND Zlib 1, CC-BY-4.0 1. The LGPL items are the optional `sharp`/libvips image binaries that Next.js installs, used unmodified and dynamically linked; CC-BY-4.0 is `caniuse-lite` browser data used at build time.

## 3. Section 6 findings (for the developer's written confirmation)

Checked in this codebase on 2026-11-30:
- **Backdoors / hidden bypasses:** none found. No code path skips the session, MFA or agency checks; `lib/session.test.ts` fails if a page or route stops checking.
- **Remote code:** none. No `eval`, `new Function`, process spawning, or scripts from other sites (CSP allows only this site). The PDF worker is bundled, not loaded from a CDN.
- **Tracking:** none. No analytics or tracking scripts.
- **Hard-coded credentials:** none in code (scan above).
- **Outside services the app calls** (only when their keys are set): Microsoft Graph (mail, Outlook), Resend (mail), Twilio (SMS), Retell (phone), Stripe (billing), Anthropic, OpenRouter, Google Gemini, Azure OpenAI (AI; providers without a HIPAA agreement stay off for real data unless `AI_NO_BAA_OK=1`).
- **Must be disclosed and decided by the Client:**
  1. **Platform administrator accounts** (`silver.platform_admins`; named in `docs/BREAK_GLASS.md`) can see every agency's staff list and counts. They are not hidden, but they belong to the developer's side; the Client decides whether they stay.
  2. **Scheduled calls to the developer's deployment:** migration `202611270024_schedule.sql` (already applied) makes the database call `https://silver-vert-delta.vercel.app` every 15 minutes and daily, with the shared cron secret. Re-point it to the Client's address:
     ```sql
     select cron.unschedule('zovavera-agent'); select cron.unschedule('zovavera-daily');
     select cron.schedule('zovavera-agent', '*/15 * * * *', $$ select net.http_get(url := 'https://<client-domain>/api/agent', headers := jsonb_build_object('authorization', 'Bearer ' || (select secret from silver.sched_secret limit 1)), timeout_milliseconds := 55000) $$);
     select cron.schedule('zovavera-daily', '0 13 * * *', $$ select net.http_get(url := 'https://<client-domain>/api/briefing', headers := jsonb_build_object('authorization', 'Bearer ' || (select secret from silver.sched_secret limit 1)), timeout_milliseconds := 55000) $$);
     ```
     Then rotate the secret: `update silver.sched_secret set secret = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');`. The GitHub workflow `.github/workflows/agent.yml` pings the same route; keep one scheduler.
  3. Migration `202611280029` records the ICC owner's user id as the owner of the ICC agency (data, not a login).
  4. `docs/BREAK_GLASS.md` and `GO_NO_GO_SCORECARD.md` contain personal email addresses; remove them if the repository will be shared more widely.

## 4. Steps only a person can complete

1. **Repository:** this folder is not a git repository. Copy the work into the Client's repository on a branch, review, and commit including `package-lock.json` (and not `.env`, `tsconfig.tsbuildinfo` or `.next/`).
2. **Database:** apply, in order, `202611300041_rate_hit_atomic.sql`, `202611300042_esign.sql`, `202611300043_time_edit_server_reason.sql`, `202611300044_platform_errors.sql` and `202611300045_ai_supervisor.sql`; set `PLATFORM_ERROR_EMAIL`; re-point the schedule (section 3.2).
3. **Configuration:** `docs/AUTH_DEPLOY.md` sections 2–3, plus `EMAIL_FROM` (the Client's sender for Resend mail).
4. **Smoke tests:** `docs/AUTH_DEPLOY.md` section 4 and `docs/ESIGN.md` "Deploy", on a phone and a desktop, including one real signing round with an emailed invite, an automatic reminder (or `/api/agent` run) and the completion email.
5. **Secrets in history:** run `gitleaks detect` on the Client's repository; rotate anything found. Rotate every key the developer has seen (Supabase service role, Resend, Microsoft client secret, Twilio, Retell, Stripe, AI keys, `CRON_SECRET`).
6. **Developer's copies:** after the Client confirms the repository is complete, the developer deletes local copies of the code, `.env`, database exports and credentials, and confirms in writing. The folder used for this work also contains a stopped development server's cache (`.next/dev`) built with dummy settings; delete it with the folder.

## 5. AI-written code disclosure

The changes listed below were written by an AI coding assistant (Anthropic Claude, via Claude Code) at the developer's direction during sessions on 2026-11-30, and checked by the automated tests and browser runs described above. **They have not been reviewed by a human yet; a developer must review them before they are merged.**

- Sign-in hardening: `lib/session.ts`, `lib/site.ts`, `lib/signup.ts`, `lib/mfa.ts`, `lib/authlog.ts`, `lib/platform-mfa.ts` (staff MFA), `lib/throttle.ts`, `lib/flash.ts`, `lib/redact.ts` (`logErr`), `lib/invite.ts` (mail), `lib/db.ts` / `lib/tenant.ts` (MFA gate, httpOnly cookies), `proxy.ts`, `app/start/page.tsx`, `app/auth/**`, `app/settings/page.tsx` (invite clash, MFA reset), `app/platform/mfa/page.tsx`, `app/workspace/subscribe/page.tsx`, `app/documents/[id]/route.ts`, `app/error.tsx`, `app/not-found.tsx`, `components/MfaPanel.tsx`, `components/StaffDirectory.tsx`.
- E-signatures: `lib/esign.ts`, `lib/esign-core.ts`, `lib/esign-pdf.ts`, `components/esign/**`, `app/esign/**`, `app/sign/**`, `app/api/agent/route.ts` (reminders), `components/Nav.tsx`, `lib/kb.ts`.
- Mail sender and alert links: `lib/agent.ts`, `lib/briefing.ts`, `lib/errlog.ts`.
- Database: `supabase/migrations/202611300041_rate_hit_atomic.sql`, `202611300042_esign.sql` (also fixes audit rows being filed under the wrong agency).
- Tests: `lib/session.test.ts`, `lib/signin.test.ts`, `lib/esign.test.ts`, `supabase/tests/esign.test.ts`, `supabase/tests/rate_limit.test.ts`; edits to `lib/adminscope.test.ts` (reviewed-call list, Windows paths) and one strengthened assertion in `supabase/tests/agency_wall.test.ts` (approved by the owner).
- Docs: `docs/AUTH_DEPLOY.md`, `docs/ESIGN.md`, this file. Styles: `components/esign/esign.css`, small additions to `app/globals.css` and `components/gr-workspace.css`.

Third-party code: no code was copied in; only the npm packages listed in section 2 were added, under their own licences.

## 6. Backend audit (2026-11-30)

Shared helpers that were hard-wired to ICC (`icc()`) but reachable by any agency's staff now work on the caller's own agency, with no ICC default:

| # | Severity | Finding | Status |
|---|---|---|---|
| B1 | P0 | `/api/kb` returned ICC's open problems (client names, care plans, authorizations, invoices) to managers of any agency. | Fixed: scoped to the caller's agency. |
| B2 | P1 | "Draft invoices" from any agency created invoices in ICC's billing; scans logged into ICC's AI activity. | Fixed. |
| B3 | P1 | A High Zova-Log at any agency texted ICC's RNs and owners. | Fixed: the filing agency's own staff. |
| B4 | P2 | Any agency's binder upload started an AI review of ICC's binder PDFs. | Fixed: ICC only. |
| B5 | P1 | Clock-time changes made by the server (approved AI clock-out) skipped the reason rule and lost the original time. | Fixed: migration `202611300043`; the AI correction records its reason. |
| B6 | P1 | `/api/reminders` was never scheduled: visit and missed-clock-out texts and the briefing watchdog never ran. | Fixed: run by the 15-minute job, each step isolated. |
| B7 | P3 | Server errors from every agency were stored and emailed under ICC (text redacted; the page path shows the agency's address). | Fixed: closed platform log `silver.platform_errors` (migration `202611300044`), shown on /platform (MFA), emailed to `PLATFORM_ERROR_EMAIL`. Old rows in `silver.app_errors` are left in place. |

Also checked: every server action re-checks the session; one unused service-role helper removed; every environment variable documented (`docs/ENVIRONMENT.md`) and kept so by a test.

**Automation for every agency (2026-11-30).** The 15-minute job now serves every agency with an active plan, each on its own data, least recently served first, within the 60-second limit: AI agent checks and suggestions (automatic actions only for kinds that agency's owner switched on), the dashboard briefing, the alert email to that agency's own owner (Settings → owner email, else its active owner; `OWNER_EMAIL` is used for ICC only), and visit-reminder texts to its own opted-in staff. Owners and admins of any agency can run the audit, refresh the briefing, email the digest and use "run checks" / "email me" in the assistant. **Still ICC only, by design:** the phone call, the Outlook inbox summary and emailed/texted briefing delivery (they use ICC's own number and mailbox from the environment), the "briefing did not run" text (ICC's owner phone), and AI review of binder PDFs (ICC's `AI_SEND_DOCS` consent; other agencies have not agreed to send documents to an AI provider). The AI briefing prompt no longer names ICC's owner.

## 7. Interface pass (2026-11-30)

All screens, functions and the visual design are unchanged; these make the interface faster and easier to use. Tests: `lib/ui.test.ts`.

- **Feedback while work happens.** Every server-action form button (about 115 of them) now shows a spinner and ignores a second click until the action finishes, so nothing is saved twice (`components/FormPending.tsx`). Forms with their own client logic (chat, MFA, uploads, AI panel) are left alone; a form whose confirm dialog can cancel it carries `data-confirm`.
- **Loading state.** Clicking any page shows a placeholder at once while live data loads (`app/loading.tsx`).
- **Faster page shell.** The sidebar and top bar read their data in parallel and check the signed token locally instead of calling the auth server again. That removes about five sequential database round trips from every page view. Each page still re-checks the session itself.
- **Smaller stylesheet.** A 121-line block of `app/globals.css` had been pasted twice. The first copy is removed (the remaining copy follows directly, so every computed style is identical), and a test stops it recurring.
- **Keyboard and phone.** Escape closes the phone menu and the AI panel. Opening the AI panel puts the cursor in its text box, and closing it returns focus to its button. The phone menu button shows a focus ring for keyboard users.
- **Clearer navigation and top bar.** Open shifts, Coverage and Clock in/out have their own icons (two pairs shared one). The "AI phone" status shows only for ICC, the one agency with a phone line; other agencies were shown a permanent "not connected" warning. The bell reads "Notifications, N waiting" to screen readers and caps at 99+.
- **Not covered yet:** signed-in staff pages were checked through the code only, because local testing has no live session. Click through them once on the deployed site.

## 8. AI supervisor (2026-11-30)

The owner made three decisions: the AI sees numbers only, it acts in three tiers, and it reports to the owner and admins. The supervisor extends the existing AI agent rather than replacing it. Code: `lib/supervisor.ts`. Migration: `202611300045_ai_supervisor.sql`. Tests: `lib/supervisor.test.ts` and `supabase/tests/supervisor.test.ts`.

- **Off until switched on.** An owner or admin turns it on per agency on the AI agent page. The switch is recorded in the audit log, and the platform kill switch stops every supervisor action and AI call.
- **Watches.** Every 15 minutes (the existing `/api/agent` job) it reads only the who/what/when of the audit log: time, person id, action and table, never record contents.
- **Notes.** It writes an activity note each hour when something happened, and a summary each evening after 6 pm Chicago time. The owner can also press "Summarize now".
- **Incidents.** Fixed rules, each with what to do:
  - many records deleted by one person (20 or more in an hour) — urgent
  - repeated failed sign-ins (10 or more in an hour) — urgent
  - a two-step sign-in reset
  - many clock-record changes (15 or more)
  - overnight activity (10 or more changes between midnight and 5 am)
  - AI actions failing (3 or more in a day)
  - decisions waiting more than 2 days (5 or more)

  Urgent incidents are emailed once to every active owner and admin. Incidents about a condition close on their own when it clears; events stay open until someone marks them reviewed.
- **Acts in tiers.**
  - **At once:** staff reminders and binder flags. A failed reminder is retried once.
  - **After a waiting period:** covering a visit, after 1 hour, or 15 minutes if the visit starts within 2 hours. The time is shown on the suggestion so a person can dismiss it. All checks are repeated, and the move stays undoable on Coverage.
  - **Never:** clock times, email, money, clinical records, staff access and anything sent to families.
- **The AI model** receives a prompt built only from numbers (`dailyPrompt`), so it may use OpenRouter without a BAA (`ai(..., { deidentified: true })`, used nowhere else). Its reply is kept only if it is plain prose with no links, addresses or ids; otherwise a built-in note is used. If no model answers within 10 seconds, the job carries on.
- **Who sees it.** Notes are readable only by the agency's owner and admins (database rule), never by other agencies.
- **Fixed alongside this.** The agent's own settings (`agent_last_run`, `alert_hash`, `alert_slot`) were never allowed by the settings table, so every write failed silently:
  - "Least recently served agency first" never worked.
  - Alert emails were not held back to twice a day, so an owner could get one every 15 minutes during the day.

  The migration allows these keys.
- **Before turning it on:**
  1. Revoke the OpenRouter key that was pasted into a chat on 2026-11-30.
  2. Put a new key in Vercel as `OPENROUTER_API_KEY`, and pick the model with `OPENROUTER_MODEL`.
  3. Make sure `RESEND_API_KEY` and `EMAIL_FROM` are set so urgent incidents can be emailed.

## 9. Pre-deployment audit (2026-11-30)

**Method.** The migrations were replayed into a throwaway database and every call in the code was checked against the result, plus browser and endpoint checks on the built app:
- **Database calls (149 files):** every table, column, filter, sort, written value, conflict key, database function and storage bucket was compared with the schema.
- **Permission checks (107 server actions, 15 routes):** each one was checked for a session, role, token or signature check before it acts.
- **Signed-in writes:** each write made with a person's own session was compared with the database's grants and row rules.
- **Menu:** each sidebar item was compared with who its page lets in.
- **Built app:** public pages, private-page refusals, scheduled-job secrets and webhook signatures were tested in the browser and over HTTP.

The audit tests are in `lib/deployaudit.test.ts`, `supabase/tests/supervisor.test.ts` and `lib/signin.test.ts`.

| # | Found | Fixed |
|---|---|---|
| D1 | Approving or declining a shift request never told the caregiver. The message was written with the manager's own session, which may not write messages; the error was ignored and the page said "The person was told." | The message is written by the server. If it fails, the page says so and suggests Office messages. |
| D2 | AI autopilot settings saved only for ICC; for every other agency "Automatic" and "Turn everything on" did nothing. | Settings are created for the agency when missing, and a failure is shown. |
| D3 | Authorizations could not be entered or renewed anywhere in the app, although the AI asks owners to fix expiring ones there. | Managers add authorizations; dates, hours and client are checked. The owner or an admin can remove one entered by mistake, with a confirm step and an audit-log record. |
| D4 | The agent's bookkeeping settings and the Retell call record were refused by the settings table. This broke the alert-email limit, the agency order and the duplicate-call guard. | Fixed in migration `202611300045`. |
| D5 | Menu items did not match their pages: Directory shown to contractors, Account management to office and RN, Contractor phone view outside demo mode (page not found), and no Audit log link for agency owners. | Each item is now shown exactly to the people its page lets in. |
| D6 | Saving an e-signature draft ignored a failed delete. | The failure is reported. |
| — | Sign-in crashed on a form sent before the page loaded, and on password reset without `APP_URL`. | Fixed earlier on 2026-11-30 (`same-origin` referrer policy; a clear message instead of a crash). |

**Checked and found sound:**
- Every database call matches the schema.
- Every action and route checks who is calling.
- Webhooks use constant-time signature checks with a replay window.
- No secrets in the source; the key pasted in chat is nowhere in the project.
- `npm audit` reports 0 vulnerabilities and the lockfile is present.
- Demo pages are closed unless demo mode is on.
- `.env` is git-ignored.
- CI runs the type-check, tests, build and audit.

**Remaining, for a person or the live system:**
- **Unchecked writes.** About 70 server writes still ignore their error result. Every column and fixed value they use matches the schema, so they can fail only on a lost connection or a record removed meanwhile. The page then shows the record unchanged rather than an error.
- **Two schedulers.** The 15-minute job is triggered by both the GitHub Action and `pg_cron`. It is safe to repeat, but keep one.
- **Live checks.** Signed-in pages for each role can only be clicked through on the deployed site with real accounts.
- **Live database.** It may differ from the migration files where changes were once made by hand; applying 0041–0045 brings it in line.

## 10. UI/UX pass (2026-11-30)

All screens, functions and data are unchanged. Tests: `lib/ui.test.ts`. Checked by rendering the real compiled stylesheet at 375 px (phone) and 1280 px (desktop), and in the browser audit of the public pages.

- **Page titles (WCAG 2.1, 2.4.2).** Every one of the 56 pages now has its own title, shown as "Schedule · ZovaVera". Before, every tab, bookmark and screen-reader announcement said only "ZovaVera".
- **A way back from detail pages.** E-signature documents, people and Zova-Logs now have a breadcrumb, using the same component as binders and folders ("← All …").
- **Destructive actions look destructive.** Remove, delete, void, revoke link, remove access and reset two-step sign-in use a red outline, distinct from neutral buttons.
- **Phones.**
  - Words no longer break mid-word in buttons ("Reassi-gn") or table cells ("Samp-le").
  - Wide tables scroll sideways, with an edge shadow showing there is more.
  - Action buttons wrap below their text.
- **Forms.** A field turns red only after the person has used it and left it invalid (`:user-invalid`).
- **Keyboard.** Ctrl+K (⌘K on a Mac) opens Ask AI from any page; the button says so.
- **Modern look.**
  - **Imagery:** original artwork served from the site (`public/ui/aurora.svg` as the app backdrop, `public/ui/network.svg` for the sidebar, sign-in panel, briefing card and dashboard hero; 3 KB in total).
  - **Glass:** frosted surfaces for the top bar, panels, cards, dialogs and messages.
  - **Accents:** a gradient hairline under panel headings, a mint glow on primary buttons, and gradient page headings.
- **Safeguards.**
  - Text always sits on a near-solid surface, so contrast stays at WCAG AA.
  - Blur is lighter on phones.
  - Surfaces are solid when the browser lacks blur support or the person turns on "reduce transparency".
  - Headings fall back to plain text in high-contrast mode.
  - Decoration is removed when printing.
  - The images are on the sign-in page's public list, so they load before sign-in.
- **Still to check by a person:** the signed-in pages for each role on the live site, since only the public pages and a markup specimen could be rendered here.
