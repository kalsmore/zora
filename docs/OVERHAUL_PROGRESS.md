# Overhaul progress (persistent checklist)

Started 2026-12-01 from the "master execution prompt". This file is updated as each phase finishes so work can resume
after a context reset without repeating itself. Earlier audits this builds on: `docs/HANDOVER.md` (sections 6–10),
`GO_NO_GO_SCORECARD.md`, `REMEDIATION_ROADMAP.md`, `AUDIT_LEDGER.md`.

Legend: `[x]` done and verified · `[~]` in progress · `[ ]` open · `[blocked]` with the reason.

## Owner decisions (2026-12-01)
- Test environment: install WSL 2, run Supabase **locally** in Docker, synthetic accounts there only. Production is not used for tests.
- Imagery: free-licence stock photos (Unsplash licence), on sign-in and public pages only; data pages stay clean.

## Phase 0 — baseline
- [x] `npx tsc --noEmit` exit 0
- [x] `npm test` 185/185 pass (includes PGlite database tests on replayed migrations)

## Phase 1 — audit (delta on the earlier audits)
- [x] Session check on every page, action and route: all 56 pages and 15 routes call `me()`, `platformAdmin()`,
      `esignManager()`, `tenant()`, a signing-link token, a webhook signature or `cronOk()`. Kept so by `lib/session.test.ts`.
- [x] Internal links: 43 distinct `href`/`redirect` targets checked against the route tree; none dead.
- [x] Open items in the earlier scorecard: only QA-08 (no browser end-to-end tests) is in scope; the other `FAIL`
      items are Track B enterprise features that were deliberately not built (not invented here either).

## Phase 2 — local test environment
- [x] WSL 2 installed (`wsl --update`, exit 0)
- [blocked] Docker engine: its WSL machine (`docker-desktop`) hangs on start (`wsl -d docker-desktop` times out;
      Docker log: `wslexec … ExecError`, "still waiting for init control API" for 23 min). Normal right after a
      first WSL install: **Windows must be restarted** (owner action). Checking the Windows feature needs admin rights.
- [x] `supabase/config.toml` (Supabase CLI 2): `silver` schema exposed, `seed.sql` OFF (it holds a real email),
      TOTP MFA on, sign-in links to localhost:3000.
- [ ] After the restart: `npx supabase start`, all migrations applied locally
- [x] Seed script written: `e2e/seed.ts` (localhost only; agency via the app's own `create_agency`; other roles via
      invite → new-user trigger, like production; a deactivated contractor; a platform admin; TOTP enrolled for every
      role that must use two-step sign-in; two synthetic clients and shifts). Secrets only in git-ignored `e2e/.state.json`.
- [x] `e2e/totp.ts` authenticator codes, checked against the RFC 6238 vectors (`lib/totp.test.ts`)
- [x] App under test runs from a copy **without any `.env` file** (scratchpad, `node_modules` junction, `next dev
      --webpack`), so production keys can never load during tests. Steps in `e2e/README.md`.

## Phase 3 — browser end-to-end (QA-08)
- [x] Playwright 1.65.1 (pinned, dev only, installed Chrome; `npm run e2e`; `npm audit --omit=dev` 0 vulnerabilities)
- [x] `e2e/public.spec.ts`: **20/20 pass** (desktop 1280 px + phone 375 px): sign-in and welcome render, photos load,
      no console errors, no sideways scroll; `/`, `/schedule`, `/people`, `/settings`, `/esign`, `/platform`,
      `/workspace`, `/fernly` all send a signed-out visitor to sign-in.
- [x] `e2e/roles.spec.ts` written: every menu page per role (owner, admin, office, RN, contractor) opens without a
      crash, redirect, console error or sideways scroll; contractor and office refused higher pages; deactivated
      account gets nothing; platform admin with two-step sign-in; wrong password refused; sign-out ends the session.
- [blocked] Running `roles.spec.ts` (needs the local Supabase → Docker → Windows restart).
- [ ] Then add: invite → accept, deactivate → refused, edit a client record (needs the run above first).

## Phase 4 — imagery
- [x] 3 photos (Unsplash licence confirmed on each photo page; credits in `public/ui/photos/CREDITS.md`), WebP 800/1600 px
      + JPEG fallback, 30–150 KB each. Rejected: two Unsplash+ (paid) results and one photo showing another care
      organisation's logo.
- [x] Sign-in panel (`/start`): photo under the brand navy gradient; text card darkened for AA contrast; 800 px on phones.
- [x] Welcome page: two-photo strip under the hero (one on phones), decorative (`aria-hidden`), lazy second image.
- [x] Removed a dead external image (`cdn.21st.dev`) from `components/gr-workspace.css` (overridden and CSP-blocked anyway).
- [x] Visual check in the browser (Playwright screenshots, desktop + phone). Fixes made from it: sign-in photo swapped
      (the wide two-person photo lost the second face in the tall panel at any crop; the scrubs photo keeps both);
      welcome photos equal height; feature cards 3-across instead of an orphaned third card (pre-existing);
      welcome header logo was invisible, a white leaf on a light page (pre-existing, `background: none` override).

## Phase 5 — brand and imagery across the frontend (2026-12-02, branch `design/imagery-brand`)
- [x] Real logo everywhere: welcome, field app, workspace and the four sign-in pages showed a leaf icon or a typed "Z";
      the field app header still said "GR". Phone-briefing defaults no longer say "GR" or greet an unset owner as "Ayub".
- [x] Photos (already-licensed set) behind full-screen messages (`.auth`: not invited, subscribe) and the field app's
      next-visit card; dark overlay under all text. Original artwork: `public/ui/care-scene.svg` (404 and error pages),
      `public/ui/empty.svg` (every empty state). Data pages unchanged.
- [x] Link preview: `app/opengraph-image.jpg` (1200×630, 50 KB) + alt text, site description, `metadataBase` from `APP_URL`.
- [x] Bug found by the visual check: `/no-access` put the sign-out `<form>` inside a `<p>` (hydration error, broken
      sign-out). Fixed; 0 hydration errors after.
- [x] Checked in Chrome at 1280 px and 375 px from the env-free copy: welcome, sign-in, no-access, 404, empty state,
      field card; no failed requests. tsc 0, `npm test` 186/186.
- [ ] More photos: sourcing was blocked in this session (automated Unsplash API access denied); needs an owner-approved source.

## Resume here after the Windows restart
- 2026-12-02: Docker engine now starts (29.9.2). `supabase start` must run from an env-free copy of `supabase/` (the CLI
  reads the root `.env.local` and failed to parse it). The first full start was stopped for low memory: free RAM first.
1. Start Docker Desktop; `docker version` must show a Server.
2. `npx supabase start` → note the anon and service keys from the output (local-only keys).
3. Seed, start the env-free copy, `npm run e2e` (see `e2e/README.md`). Fix whatever `roles.spec.ts` finds, page by page.

## Outstanding / blocked
- (none yet)
