# Frontend rebuild: progress and feature preservation register

Branch `redesign/frontend` (from `fix/audit-should-fix`). Started 2026-12-02.
Rule for this work: new look, same system. No server action, query, route, permission check, table or migration was changed.

## Status legend
- **Tested**: checked in a real browser (Chrome via Playwright) against the running app.
- **Previewed**: the real compiled CSS rendered against a static copy of the page structure with placeholder data (no database).
- **Built**: typecheck, unit/source tests and production build pass; not yet seen in a browser with real data.
- **Blocked**: needs a local database (Docker Desktop is not running) to sign in as each role.

## Stages
| Stage | State |
|---|---|
| 1–2 Discovery, route and feature inventory | Done (table below) |
| 3 Design system (tokens, type, light/dark, components) | Done: `app/globals.css` rewritten from scratch; Inter replaces Bricolage/DM Sans |
| 4 Public website | Done and tested: `/welcome` |
| 5 Authentication pages | Done; sign-in tabs tested; reset/confirm/MFA built only (need email links/sessions) |
| 6 Application shell | Done: sidebar, top bar with breadcrumbs, theme switch, profile. Previewed |
| 7 Dashboard | Done: new hero, tiles, two-column layout. Previewed |
| 8 Operational pages | Restyled through the shared component classes; markup unchanged. Built, partly previewed |
| 9 Imagery and theming | Done: photos on welcome, sign-in, dashboard hero, field app, full-screen messages; light and dark |
| 10 Responsive | Public pages tested at 1440 and 390 px; app previewed at 1440 and 390 px |
| 11–12 Backend integration and regression with real data | **Blocked** (see below) |
| 13 Old frontend retirement | Done: the old layered stylesheet, `gr-workspace.css`, the empty `agency-morning.css` and the old font packages were removed |
| 14 Final verification | Partial: automated checks pass; the click-through with each role is still to do |

## Design system
- Colours: white `#FFFFFF` surfaces, navy `#172B49` (navigation, primary buttons, text), muted green `#78958A` (accents, active states), neutral `#F2F5F3` (page ground). For text on white, green is darkened to `#46685B` so it meets WCAG AA contrast.
- Dark theme: its own palette (`[data-theme="dark"]`), not an inversion. The choice is kept per browser in `localStorage` (`zv-theme`). With no choice saved, the system setting applies. It is set before first paint by `THEME_SCRIPT` in `components/Theme.tsx`.
- Type: Inter Variable (self-hosted via `@fontsource-variable/inter`, so there are no external font requests and the CSP is unchanged).
- Status is always shown as a word as well as a colour (`.status`, `.pill`).

## Feature preservation register
Each feature keeps its route, server action, data access and permission check. Only presentation changed. Roles: O owner, A admin, F office, R rn, C contractor, P platform admin.

| Feature | Route | Roles | Backend (unchanged) | New frontend | Verify |
|---|---|---|---|---|---|
| Public site | /welcome | public | none | Rebuilt page: hero photo, roles, modules, security, steps | Tested |
| Sign in / invited / new agency / forgot | /start | public | `signIn`, `emailLink`, `codeSignIn`, `signUp`, `forgot`, `oauth` actions | `AuthFrame` + same forms | Tested (render); submit not tested |
| Confirm email, reset password, MFA | /auth/confirm, /auth/reset, /auth/mfa | signed-in | `confirm`, `verify`, `setPassword`, `MfaPanel` | `AuthFrame` | Built |
| Not invited | /no-access | signed-in | `claim_invite` | `.auth` card | Built |
| Dashboard (managers) | / | O A F R | `snapshot`, `tiles`, `runBriefing`, `runFullAudit`, `sign_requirement` | New hero, tiles, readiness, attention, briefing, visits, modules | Previewed |
| Dashboard (contractor preview) | /?view=contractor, /contractor-preview | managers, demo | same | Hero + same panels | Built |
| Field app | /field | C (managers preview) | `sign_requirement`, messages, shifts | Navy top bar, photo next-visit card, bottom tabs | Built |
| Schedule, coverage, open shifts | /schedule, /coverage, /open-shifts | all / mgr | `cancelVisit`, undo, shift requests | Shared table, week grid and chip styles | Built |
| Visits, clock, my time | /visits, /clock, /my-time | all | time_entries, `GeoForm` | Clock hero, entries list | Built |
| Authorizations | /authorizations | mgr | authorizations actions | Shared form/table | Previewed (structure) |
| Zova-Logs | /tlogs, /tlogs/new, /tlogs/[id], /notes | all | tlogs, service_notes | Form grid, lists | Built |
| RN oversight | /oversight | mgr | service_notes, rn_visits | Lists | Built |
| Binders | /binders, /binders/[id] | mgr | evidence upload/replace, requirements | Binder library, upload card | Built |
| Clients, employees, credentials, directory, person | /clients, /employees, /credentials, /people, /people/[id] | mgr | reads + `log_read` | Directory component, tables | Built |
| Recruiting | /recruiting | mgr | candidates actions | Cards, steps | Built |
| Messages, announcements, family updates | /messages, /announcements, /family-updates | all / mgr | messages, announcements, family_updates | Threads, bubbles, lists | Built |
| Billing, documents, e-signatures, signing | /billing, /documents, /esign, /esign/[id], /sign/[token] | mgr / public token | invoices, company_documents, esign_* | Shared + `esign.css` (now theme-aware) | Built |
| Reports | /reports, /reports/[kind] | mgr | CSV route handlers | Modules list | Built |
| AI agent, AI activity, command bar, chat | /agent, /ai, CommandBar, ChatPanel | mgr | agent_proposals, ai_* | Chips, folds, command panel | Built |
| Notifications, profile | /notifications, /profile | all | reads, `set_my_phone`, rename | Notification cards | Built |
| Team, settings, setup, audit | /team, /settings, /setup, /audit | O A (audit: O) | invites, staff, settings | Settings layout, directory | Built |
| Platform | /platform, /platform/[id], /platform/mfa | P | orgs, platform_flags | Shared | Built |
| Folder workspace | /workspace/* | tenant members | org_folders, ai_proposals | Navy workspace bar | Built |
| Demo | /demo | demo only | none (fictional) | Morning demo now styled (its CSS file was empty) | Built |
| 404 / error | any | all | none | Status card | Tested (404) |

## Blocked: what is still needed for full verification
1. Start Docker Desktop. Then run a local Supabase with the migrations and a seed that has one test agency and one account per role.
2. Sign in as owner, admin, office, RN and contractor. On each page check light and dark themes, desktop and phone, and every form submission.
3. Do not run this against production (`.env`): the click-through writes data.
