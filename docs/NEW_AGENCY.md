# Launching a new agency (single-tenant: one database + one deployment per agency)

Same code, separate everything else. Never share a database between agencies.

1. Create a new Supabase project and a new Vercel project from this repo.
2. Apply `supabase/migrations/` in order. KNOWN GAP: `202611270012_folder_detail.sql` is only a comment; the folder tables
   (org_items, org_docs, org_events, org-docs bucket, binders.approved_at) were created by hand on the ICC database
   and must be recovered into real SQL before a fresh database matches production.
3. KNOWN GAP: migrations `202611270007` (invoices) and `202611270008` (messages, announcements, a family update) insert demo rows.
   Do not run them against a real agency database; strip the demo inserts first.
4. Set Vercel env (never in code): AGENCY_NAME, OWNER_FIRST_NAME, ASSISTANT_BRAND, OWNER_EMAIL, EMAIL_FROM,
   SUPABASE keys. Leave AI_SEND_DOCS, OPENROUTER_API_KEY, AI_ENABLED, RESEND/Retell/Twilio unset until the agency
   approves each provider (and any agreement it needs).
5. Invite the agency owner by email; they set their own password. No shared logins.
6. Run the AI self-test and sign in as a fictional staff member before adding any real record.

## AI privacy switch
OpenRouter and Gemini have no HIPAA BAA. With real client data (DEMO_MODE not 1) they stay off until AI_NO_BAA_OK=1 is set. Use a provider with a BAA (Azure OpenAI, Anthropic enterprise) for real PHI.

## Scheduler
.github/workflows/agent.yml pings /api/agent every 15 min. Repo secrets: APP_URL, CRON_SECRET (same value as the Vercel env var).

## Gmail sign-in (optional)
Invites match by email, so Gmail and Outlook both work. Outlook is always on. To turn on Gmail: Supabase → Authentication → Providers → Google (add a Google OAuth client id/secret, redirect URL from Supabase), then set `GOOGLE_LOGIN=1` in Vercel and redeploy. The Google button stays hidden until then.
