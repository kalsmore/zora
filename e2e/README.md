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

## Without Docker: a separate hosted test project

For machines that cannot run Docker (a local Supabase needs about 4 GB free memory).

1. On supabase.com create a **new, empty** project for testing only (free plan). Never use the production project.
2. Save its values in a file **outside** the repository, e.g. `C:\Users\<you>\Downloads\zovavera-test.env`:
   ```
   E2E_SUPABASE_URL=https://<test-ref>.supabase.co
   E2E_ANON_KEY=<test project anon key>
   E2E_SERVICE_ROLE_KEY=<test project service_role key>
   E2E_DB_URL=postgresql://postgres:<db password>@db.<test-ref>.supabase.co:5432/postgres
   ```
3. Apply the migrations to the test project only: `npx supabase db push --db-url "$E2E_DB_URL"`.
4. Seed it. The seed refuses any hosted project unless it is named, and always refuses production (`lib/e2eguard.ts`):
   `E2E_ALLOW_PROJECT=<test-ref> E2E_PROD_SUPABASE_URL=<production URL> npx tsx e2e/seed.ts`
5. Start the app with the **test** values (step 3 of the local steps, using the test URL and keys), then `npm run e2e`.
