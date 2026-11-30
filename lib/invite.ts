
import { siteUrl } from './site'
import { logErr } from './redact'

const env = process.env

// Select the configured email provider.
export function mailVia(
  e: Record<string, string | undefined>,
): 'resend' | 'microsoft' | null {
  if (e.RESEND_API_KEY && e.EMAIL_FROM) return 'resend'

  if (
    e.MS_TENANT_ID &&
    e.MS_CLIENT_ID &&
    e.MS_CLIENT_SECRET &&
    e.OWNER_MAILBOX
  ) {
    return 'microsoft'
  }

  return null
}

export const mailReady = () => mailVia(env) !== null

// Send email through Resend.
async function sendResendEmail(
  to: string,
  subject: string,
  text: string,
): Promise<boolean> {
  try {
    if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
      console.error('Resend configuration is incomplete')
      return false
    }

    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [to],
        subject,
        text,
        ...(env.EMAIL_REPLY_TO
          ? { reply_to: env.EMAIL_REPLY_TO }
          : {}),
      }),
      signal: AbortSignal.timeout(20000),
    })

    if (!r.ok) {
      const errorBody = await r.text()
      console.error('Resend email failed:', r.status, errorBody)
      return false
    }

    return true
  } catch (error) {
    logErr('Resend email error', error)
    return false
  }
}

// Obtain Microsoft Graph access token.
async function graphToken(): Promise<string> {
  const { MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET } = env

  if (!MS_TENANT_ID || !MS_CLIENT_ID || !MS_CLIENT_SECRET) {
    throw new Error('Microsoft 365 credentials are not configured')
  }

  const response = await fetch(
    `https://login.microsoftonline.com/${MS_TENANT_ID}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: MS_CLIENT_ID,
        client_secret: MS_CLIENT_SECRET,
        scope: 'https://graph.microsoft.com/.default',
      }),
      signal: AbortSignal.timeout(15000),
    },
  )

  if (!response.ok) {
    throw new Error(
      `Microsoft token request failed: HTTP ${response.status}`,
    )
  }

  const data = await response.json()

  if (!data.access_token) {
    throw new Error('Microsoft did not return an access token')
  }

  return data.access_token as string
}

// Always use the configured application URL for email links.
async function appUrl(path: string, base?: string): Promise<string> {
  return `${base ?? (await siteUrl())}${path}`
}

// Send email using the configured provider.
async function sendMicrosoftEmail(
  email: string,
  subject: string,
  message: string,
): Promise<boolean> {
  if (mailVia(env) === 'resend') {
    return sendResendEmail(email, subject, message)
  }

  try {
    const mailbox = env.OWNER_MAILBOX

    if (!mailbox || !email) {
      throw new Error('Sender mailbox or recipient is missing')
    }

    const token = await graphToken()

    const response = await fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            subject,
            body: {
              contentType: 'Text',
              content: message,
            },
            toRecipients: [
              { emailAddress: { address: email } },
            ],
            ...(env.EMAIL_REPLY_TO
              ? {
                  replyTo: [
                    {
                      emailAddress: {
                        address: env.EMAIL_REPLY_TO,
                      },
                    },
                  ],
                }
              : {}),
          },
          saveToSentItems: true,
        }),
        signal: AbortSignal.timeout(20000),
      },
    )

    if (!response.ok) {
      const errorBody = await response.text()
      console.error(
        'Microsoft Graph email failed:',
        response.status,
        errorBody,
      )
      return false
    }

    return true
  } catch (error) {
    logErr('Microsoft Graph email error', error)
    return false
  }
}

// Send an invitation email.
export async function sendInvite(
  email: string,
  name: string,
): Promise<'sent' | 'saved'> {
  try {
    const url = await appUrl('/start?mode=signin')

    const sent = await sendMicrosoftEmail(
      email,
      'You are invited to ZovaVera',
      `Hi ${name || 'there'},

You have been invited to ZovaVera.

Open this link, enter this same email address, and sign in:
${url}

If you were not expecting this, you can ignore this email.`,
    )

    return sent ? 'sent' : 'saved'
  } catch (error) {
    logErr('Invitation email preparation failed', error)
    return 'saved'
  }
}

// Send Supabase verification or password recovery email.
export async function sendVerify(
  email: string,
  hashed: string,
  type: 'signup' | 'magiclink' | 'recovery',
  base?: string,
): Promise<boolean> {
  try {
    if (!hashed) return false

    if (type === 'recovery') {
      const url = await appUrl(
        `/auth/reset?token_hash=${encodeURIComponent(hashed)}`,
        base,
      )

      return await sendMicrosoftEmail(
        email,
        'Reset your ZovaVera password',
        `We received a request to reset the password for this ZovaVera account.

Open this link to choose a new password:
${url}

The link works once and expires soon. If you did not ask for this, ignore this email; your password stays the same.`,
      )
    }

    const url = await appUrl(
      `/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=${encodeURIComponent(type)}`,
      base,
    )

    return await sendMicrosoftEmail(
      email,
      'Confirm your email for ZovaVera',
      type === 'signup'
        ? `Open this link to confirm your email and choose your password:

${url}

The link works once and expires soon. If you did not create a ZovaVera account, ignore this email; nothing is set up without it.`
        : `Open this link to confirm your email and finish signing in:

${url}

The link works once and expires soon. If you did not request this, ignore this email.`,
    )
  } catch (error) {
    logErr('Verification email preparation failed', error)
    return false
  }
}

// Notify an existing account holder without exposing account existence.
export async function sendNotice(
  email: string,
  base: string,
): Promise<boolean> {
  return sendMicrosoftEmail(
    email,
    'Your ZovaVera account',
    `Someone (probably you) tried to create a new ZovaVera agency with this email address, which already has an account.

To get in, sign in here: ${base}/start?mode=signin
Forgot your password? Reset it here: ${base}/start?mode=forgot

If this was not you, ignore this email. Nothing was changed.`,
  )
}

// Send general emails, including e-signature requests and receipts.
export async function sendMail(
  to: string,
  subject: string,
  text: string,
): Promise<boolean> {
  return sendMicrosoftEmail(to, subject, text)
}
