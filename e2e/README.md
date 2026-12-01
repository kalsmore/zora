# Browser end-to-end tests (Playwright)

Run against a **local** stack only. The app under test must never see production keys, so it runs from a copy of
the project that has no `.env` files, with only local values passed in.

1. Start local Supabase (Docker Desktop running): `npx supabase start`. It applies every file in
   `supabase/migrations/`. `supabase/seed.sql` is switched off in `supabase/config.toml` (it holds a real address).
2. Seed one synthetic agency and an account per role (random passwords, kept only in git-ignored `e2e/.state.json`):
   `E2E_SUPABASE_URL=http://127.0.0.1:54321 E2E_SERVICE_ROLE_KEY=<service key from supabase status> E2E_ANON_KEY=<anon key> npx tsx e2e/seed.ts`
3. Start the app from an env-free copy (`node_modules` linked) with the local values:
   `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon> SUPABASE_SERVICE_ROLE_KEY=<service> APP_URL=http://localhost:3000 npx next dev --webpack -p 3000`
   (webpack, because Turbopack does not follow a linked `node_modules` outside the folder).
4. `npm run e2e` (Chrome must be installed). Screenshots go to `e2e/results/` (git-ignored).

`public.spec.ts` needs no database. `roles.spec.ts` is skipped until step 2 has run. Accounts: owner, admin, office,
RN, contractor, a deactivated contractor and a platform admin; every role that must use two-step sign-in has an
authenticator enrolled, and the tests type real codes (`e2e/totp.ts`).
