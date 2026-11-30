# silver-vert engineering rules
- `proxy.ts` is routing only, never an auth boundary. Every Server Component, Server Action and Route Handler re-checks the session with `me()` (active staff) or `platformAdmin()`.
- One agency = one `org_id`. Every service-role query must be scoped with `adminFor(org)` / `mine()` / `icc()`, never a client-supplied org id.
- Every new table: `enable row level security`, a restrictive `org_wall` policy, `fk_same_org` and `audit` triggers, and a migration file in `supabase/migrations/` (apply via MCP only after the file exists).
- Every P0/P1 fix: write the failing test first, commit it, then fix. Never edit a committed assertion to make it pass.
- Never `git push --force`, `git reset --hard`, or run `supabase/demo/*.sql` against production.
- Simplest boring solution; touch only files in the active PR (~100-300 lines). Verify with `npx tsc --noEmit` and `npm test` before finishing.
- Stack: Next.js 16, Supabase schema `silver`, Vercel auto-deploy from main. Tests: `tsx --test lib/*.test.ts`.
