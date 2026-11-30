# Platform admin break-glass (lost phone)

Platform pages (`/platform/**`) need the admin row **and** an authenticator code. If an admin loses their phone:

1. **Use the other admin.** There are two platform admins (ayubhuruse148@gmail.com, ayubmahad7@gmail.com). Either one can still sign in to `/platform` with their own phone.
2. **Remove the lost factor** (Supabase dashboard → Authentication → Users → the person → Factors → delete), or with the service role:
   `auth.admin.mfa.deleteFactor({ userId, id })`.
3. The admin signs in again. `/platform/mfa` asks them to set up a new authenticator app.

If **both** phones are lost: in the Supabase dashboard delete the factors for both users (you own the project), then each re-enrolls.

Never add a code bypass or an environment switch that skips the check. The agencies' own apps (`/icc/...`) do not depend on platform MFA, so a lockout here never stops agency work.

Keep both admins enrolled on a different phone or authenticator each, and store the authenticator's backup/export per its own instructions.
