# Silver Vert — ICC Digital Headquarters

One company. One platform. One dashboard. One AI executive assistant.
Owner: Integrated Community Care LLC (ICC), Bloomington, MN — comprehensive home care (MDH 144A).

## Capability map

| Module id | Responsibility | Depends on |
|---|---|---|
| identity | Microsoft (Entra ID) single sign-on, roles, session timeout | — |
| audit | Every insert/update/delete recorded; PHI reads recorded; insert-only | identity |
| people | Client and contractor profiles | identity, audit |
| operations | Scheduling/shifts, clock-in/out with location, service notes & T-Logs, RN review | people |
| compliance | 18 digital binders, requirements, evidence uploads, signatures, training, due dates | identity, audit |
| readiness | 🟢/🟡/🔴 per requirement, per binder, overall; attention list | compliance, operations |
| apps | Clickable tiles: Outlook, EVV, Billing, Calendar, Documents, Records | identity |
| assistant | Daily executive briefing: readiness, ops issues, Outlook summary, MDH email flags, deadlines, priorities; dashboard + email + phone call | readiness, operations, apps |

Build order: identity → audit → people, compliance → operations → readiness → apps → assistant.

## Readiness rules (deterministic, no AI)

Per requirement:
- 🔴 **Missing** — never completed.
- 🔴 **Overdue** — due date has passed.
- 🟡 **Needs attention** — due within 30 days.
- 🟢 **Complete** — completed and not due within 30 days.

Binder = worst of its requirements. Company = worst of all binders, plus % green.
Operations add to the attention list: open clock-ins older than 12 h, visits with no note, notes waiting for RN review.

## Roles

| Role | Sees |
|---|---|
| owner | Everything, incl. audit log |
| admin / office | Everything except audit log |
| rn | Everything except audit log; signs off notes |
| contractor | Own shifts, own time entries, own notes, the clients on their own shifts |

## AI boundary

The assistant reads, summarizes, flags and recommends. It never signs, submits, bills, approves or sends email on ICC's behalf. All approvals stay with management.
The phone call says counts and priorities only — no client names or health details.

## Defaults chosen (change in `.env` / settings, not code)

| Decision | Default | Why |
|---|---|---|
| Database, auth, files | Supabase (HIPAA add-on, BAA) | Matches the zovavera-workforce stack |
| Hosting | Vercel (Pro + HIPAA BAA) | Same |
| Login | Microsoft Entra ID via Supabase Azure provider | One login with Outlook |
| Outlook | Microsoft Graph, app permission `Mail.Read` scoped to the owner mailbox | Morning summary without anyone logged in |
| AI model | Any BAA-covered provider: Anthropic API or Azure OpenAI (env switch) | HIPAA |
| Phone call | Twilio Voice (BAA available) | Reads counts only |
| EVV / Billing | Tiles open the vendor (e.g. HHAeXchange) in a new tab; SSO where the vendor supports Entra | Vendors own their login |

## Acceptance (V1 done when)

1. Staff sign in with their Microsoft account; nobody without a role gets in.
2. Dashboard shows the company indicator, all 18 binders with colors, attention list, today's shifts, app tiles, latest briefing.
3. Opening a binder lists its requirements; uploading evidence or signing turns an item green and sets the next due date.
4. A contractor can clock in and out from a phone; location and server time are recorded.
5. A contractor writes the service note / T-Log for a visit; an RN reviews and signs it.
6. Managers schedule shifts and see client and contractor profiles; contractors see only their own.
7. Every change is in the audit log with who and when; the owner can view it; nobody can edit or delete it.
8. Each morning the owner receives the briefing on the dashboard, by email and by phone.

## Before real client data

- Signed BAAs: Supabase, Vercel, Microsoft 365, AI provider, Twilio.
- HIPAA security risk assessment.
- Supabase: enable PITR backups, set JWT/session timeout to 15–30 min idle.
- Replace the 18 seeded binder titles with ICC's revised binder list (see `supabase/seed.sql`).
