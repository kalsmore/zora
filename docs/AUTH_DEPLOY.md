# Sign-in system: deployment checklist

Do every step before real users sign in. Code changes are covered by `npm test` (`lib/session.test.ts`, `lib/signin.test.ts`, `supabase/tests/rate_limit.test.ts`); these steps are settings code cannot change.

## 1. Database
- [ ] Apply `supabase/migrations/202611300041_rate_hit_atomic.sql` (atomic sign-in limiter + index). Check: `select pg_get_functiondef('silver.rate_hit(text,int,interval)'::regprocedure)` contains `pg_advisory_xact_lock`.

## 2. Vercel environment (Production)
| Variable | Value | Why |
|---|---|---|
| `APP_URL` | `https://<your production domain>` (no trailing slash) | Every emailed link and sign-in redirect uses it. Without it (and without Vercel's automatic `VERCEL_PROJECT_PRODUCTION_URL`) sign-up and reset refuse to run rather than trust the request's Host header. |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `OWNER_MAILBOX` | Microsoft 365 app with `Mail.Send` | Sends sign-up, reset and "you already have an account" emails. Sign-up is unavailable without it; reset falls back to Supabase's email. |
| `MFA_REQUIRED_ROLES` | leave unset (default `owner,admin,office,rn`) | Roles that must set up an authenticator. Anyone who has one must always use it. Set `''` only on a demo deployment. |
| `SIGNUP_HOURLY_MAX` | leave unset (default `50`) | New agencies per hour, counted after email confirmation. |

Add these four names to `.env.example` too.

## 3. Supabase dashboard
- [ ] **Authentication → URL Configuration**: Site URL = `APP_URL`; Redirect URLs include `https://<domain>/auth/callback**`.
- [ ] **Authentication → Sessions**: inactivity timeout 30 minutes (matches the app's idle logout) and time-box 12 hours. This is the server-side limit: it also stops a stolen refresh token used outside the browser (audit #5). Pro plan.
- [ ] **Authentication → Multi-Factor**: TOTP enabled.
- [ ] **Authentication → Providers → Email**: minimum password length 10, required characters lower+upper+digit+symbol, **leaked-password protection on** (OPS-03), email OTP expiry 3600 s or less.
- [ ] **Settings → JWT Keys**: switch to asymmetric signing keys, so the proxy checks sessions locally (no Auth round-trip per request).
- [ ] If `MICROSOFT_LOGIN=1`: the Azure provider must accept only verified emails (Entra optional claim `xms_edov`), because invites match by email.

## 4. Smoke test on the deployed site (about 10 minutes)
1. Create an agency with a fresh address: the screen says "check your email"; the email link shows a **Continue** button; you choose a password; you land in the app and are asked to set up an authenticator.
2. Create an agency again with the same address: the same screen; the inbox gets "you already have an account".
3. Sign out, sign in with the password and code. Wait 31 minutes idle: you are signed out with the inactivity message. Sign in again at once: no false timeout.
4. "Forgot password?": the email link shows **Continue**, then the authenticator code, then the new password; you are signed out everywhere and sign in with the new one.
5. As owner: Settings → Staff access → a staff member → **Reset two-step sign-in**. Audit log shows `mfa_reset`, `sign_in`, `sign_out`, `password_reset`, `sign_in_failed`.
6. Invite an address that is staff at another agency: "already belongs to another agency", not "Invitation emailed".

## Rollout note
On the first sign-in after this release every owner, admin, office and RN user is asked to set up an authenticator app (about a minute). Tell staff before deploying. A lost phone is reset by the agency owner/admin (Settings → Staff access), or for owners by a platform admin in the Supabase dashboard (docs/BREAK_GLASS.md).

## Known limits (by design, not bugs)
- A login belongs to one agency (`staff.id` is the login). A caregiver working for two agencies needs two email addresses. Changing this is a data-model project.
- The "I was invited" link is sent by Supabase's mailer; mail scanners can use it up. The 6-digit code in the same email is the fallback.
- The sign-in limiter lets requests through if its own database call fails (availability over lockout); Supabase Auth's own rate limits still apply.
