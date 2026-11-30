# Environment variables

Every variable the code reads (kept complete by `lib/backend.test.ts`). Set them in Vercel → Settings → Environment Variables; never in code. Values marked *secret* must be rotated if anyone outside the Client has seen them.

## Required in production

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (public). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (public by design; the database's row rules protect data). |
| `SUPABASE_SERVICE_ROLE_KEY` | *Secret.* Server-only database access; also signs status messages. Without it in production those pages error rather than use a weak key. |
| `APP_URL` | Public https address, no trailing slash. Every emailed link and redirect uses it; never the request's Host header. Falls back to `VERCEL_PROJECT_PRODUCTION_URL` (set by Vercel). |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` (*secret*), `OWNER_MAILBOX` | Microsoft 365 app (`Mail.Send`, `Mail.Read`) and the Client's sending mailbox: sign-up, reset, invite and e-signature emails; Outlook summary in the briefing. Sign-up is unavailable without them. |
| `PLATFORM_ERROR_EMAIL` | The platform operator's address for server-error notices (at most one per 6 hours; all errors are on the Platform page). Also needs `RESEND_API_KEY` and `EMAIL_FROM`. |
| `CRON_SECRET` | *Secret.* Bearer token for `/api/agent`, `/api/briefing`, `/api/org-review`, `/api/reminders`. (The database schedule may use `silver.sched_secret` instead.) |

## Sign-in and security

| Variable | Default | Purpose |
|---|---|---|
| `MFA_REQUIRED_ROLES` | `owner,admin,office,rn` | Roles that must set up an authenticator. Set `''` only on a demo deployment. |
| `SIGNUP_HOURLY_MAX` | `50` | New agencies per hour (counted after email confirmation). |
| `EMAIL_LOGIN` | on | `0` hides the "I was invited" email-link sign-in. |
| `MICROSOFT_LOGIN`, `GOOGLE_LOGIN` | off | `1` shows the Microsoft / Google sign-in buttons (configure the provider in Supabase first). |
| `ENABLE_DEMO_ROUTES` | off | `true` only on a separate sales deployment: enables `/demo` and `/contractor-preview`. |
| `DEMO_MODE` | off | `1` = fictional demo data deployment (scripted briefing, AI privacy switch relaxed). Never on a real agency. |

## Email (Resend: alerts, digest, error notices, emailed briefing)

| Variable | Purpose |
|---|---|
| `RESEND_API_KEY` | *Secret.* Resend key with sending access. |
| `EMAIL_FROM` | The Client's sender, e.g. `Agency Name <alerts@agency-domain>` (domain verified in Resend). No email is sent through Resend without it. |
| `OWNER_EMAIL` | Owner's address for alerts if the Settings value is empty. |
| `EMAIL_REPLY_TO` | Optional. Email address that receives replies to outgoing messages. |
## Billing (Stripe, self-serve agencies)

| Variable | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | *Secret.* Creates checkout sessions. |
| `STRIPE_PRICE_ID` | The subscription price. |
| `STRIPE_WEBHOOK_SECRET` | *Secret.* Verifies `/api/stripe/webhook`. |
| `BILL_RATE_CENTS` | Hourly rate for drafted client invoices (default `3200`). |

## AI (all optional; off unless set)

| Variable | Purpose |
|---|---|
| `AI_PROVIDER` | `anthropic`, `azure`, `gemini` or `openrouter`. |
| `AI_ENABLED` | `1` turns on paid Anthropic calls. |
| `ANTHROPIC_API_KEY` | *Secret.* |
| `AI_MODEL` | Model id for Anthropic or Gemini. |
| `AZURE_OPENAI_KEY` (*secret*), `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT` | Azure OpenAI. |
| `GEMINI_API_KEY` | *Secret.* No HIPAA agreement: real data stays off it unless `AI_NO_BAA_OK=1`. |
| `OPENROUTER_API_KEY` (*secret*), `OPENROUTER_MODEL` | OpenRouter. Same rule as Gemini for real data. The AI supervisor's summaries contain counts only, so it may use OpenRouter without `AI_NO_BAA_OK`. `OPENROUTER_MODEL` picks the model (default `google/gemini-2.5-flash`), e.g. `deepseek/deepseek-chat`. |
| `AI_NO_BAA_OK` | `1` = the Client accepts sending real data to providers without a HIPAA agreement. |
| `AI_SEND_DOCS` | `1` = binder PDFs may be sent to the AI for review. |
| `AI_DAILY_MAX` (6), `CHAT_DAILY_MAX` (30) | Daily caps on AI briefings and assistant chats. |

## Phone and text (all optional)

| Variable | Purpose |
|---|---|
| `RETELL_API_KEY` (*secret*), `RETELL_FROM_NUMBER`, `RETELL_AGENT_ID`, `RETELL_DEMO_AGENT_ID` | Retell voice calls for the morning briefing (demo agent only in demo mode). |
| `CALL_DAILY_MAX` | Phone calls per day (default `5`). |
| `OWNER_PHONE` | Owner's mobile for calls and texts. |
| `TWILIO_SID`, `TWILIO_TOKEN` (*secret*), `TWILIO_FROM` | Twilio SMS. Needs A2P 10DLC registration before any switch below is turned on. |
| `SMS_ALERTS_ENABLED` | `1` = text RNs/owners about a High Zova-Log and the owner if the briefing did not run. |
| `SMS_REMINDERS_ENABLED` | `1` = text staff before a visit and after a missed clock-out (who opted in). |
| `BRIEFING_SMS_ENABLED` | `1` = text the owner that the briefing is ready / the call was missed. |

## Branding

| Variable | Purpose |
|---|---|
| `AGENCY_NAME`, `ASSISTANT_BRAND`, `OWNER_FIRST_NAME` | Defaults for names shown and spoken; Settings → Agency identity overrides them. |
