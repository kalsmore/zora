# Silver Vert — ICC Digital Headquarters

See `SPEC.md` for scope. Stack: Next.js 16 on Vercel, Supabase (Postgres, auth, files).

## Run
1. Supabase: run `supabase/migrations/*.sql` in order, then `supabase/seed.sql`. Everything is in the `silver` schema — add `silver` to Settings → API → Exposed schemas. (Test copy lives in the zovavera-workforce-staging project.)
2. Sign-in works out of the box with an emailed link (Gmail or Outlook, no setup). Optional buttons: Supabase → Auth → Providers → Azure (Entra ID app) then set MICROSOFT_LOGIN=1; Google then GOOGLE_LOGIN=1.
3. Copy `.env.example` to `.env.local`, fill in, `npm install && npm run dev`.

## Checks
- `npm test` — readiness and timezone logic
- `npm run typecheck`, `npm run build`
- `supabase/rls_test.sql` — permission tests (run on a scratch database)

## Daily Operations
| Screen | Who | What |
|---|---|---|
| Clock | contractor | Clock in/out on a phone; location + server time; can't edit times |
| Notes | contractor, RN | Visit note after clock-out; locked once signed; RN sign-off |
| T-Logs | everyone | Therap-style: Type, Notification Level, Summary, Description, Reporter, attachments + photo; locked once submitted; RN review |
| Schedule | managers | Shifts with weekly repeat and double-booking check; contractors see their own |
| People | managers | Client profiles, care plan (approval resets when edited), T-Logs, RN visits; every open is audited |
| Oversight | RN, managers | T-Logs to review (High first), notes to sign off, care plans to approve, RN visit due dates, record RN visits |
# zora
