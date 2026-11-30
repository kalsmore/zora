# E-signatures

Managers (owner, admin, office, RN) use **E-signatures** in the menu (`/esign`). Signers need no account.

## How it works
1. Upload a PDF (up to 4 MB). It is stored once in the private `esign` bucket with its SHA-256; the database refuses any change to that record, and the file is never overwritten.
2. Add signers (name + email) and place fields (signature, initials, date signed, full name, text) by tapping the page; drag to move.
3. Send: each signer gets a personal link by email. Only the link's SHA-256 is stored. Links expire (7-90 days), can be revoked, and are replaced by "Send new link".
4. The signer opens the link on a phone or computer, adopts a signature by drawing, typing or uploading a picture, fills the fields, ticks the consent box and finishes. `silver.esign_submit()` checks the link and records everything in one transaction, so a link can be used once only.
5. When the last signer finishes, the server re-checks the original's fingerprint, draws every signature into a **new** PDF with a certificate of completion (signers, times, IPs, audit trail, original SHA-256), stores it beside the original, and emails each signer a separate 30-day download link.

The audit trail (`silver.esign_events`, append-only) records uploads, edits, sends, opens, signatures, revocations, new links, voids, completion and every download, with date-time, IP address and device.

## Deploy
- Apply `supabase/migrations/202611300042_esign.sql` (tables, locks, `esign_submit`, private bucket, reserved addresses, audit fix).
- Needs the Microsoft 365 mailer and `APP_URL` (see `docs/AUTH_DEPLOY.md`).
- Smoke test: send a 2-page PDF to two of your own addresses; sign one on a phone (draw) and one on a computer (type or upload); download the signed PDF; check that both signing links now say "already signed", that a revoked link refuses, and that the audit trail shows each step with an IP.

## Limits
- PDFs up to 4 MB and 200 pages; password-protected PDFs are refused with a message.
- Signers sign in any order (no enforced sequence) and cannot decline in the app; they reply to the sender instead.
- Text in the PDF uses a standard font (Latin letters); other scripts print as "?". Signature images are unaffected.
