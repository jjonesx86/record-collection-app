# Supabase auth email templates

Paste these into **Supabase → Authentication → Emails → Templates** (they live
in Supabase, not in the app; these files are the source of truth). Sent via
Resend (custom SMTP, sender no-reply@vinyly.ai).

| Template in Supabase | Subject | File |
|---|---|---|
| Confirm signup | Confirm your Vinyly account | confirm-signup.html |
| Reset password | Reset your Vinyly password | reset-password.html |
| Change email address | Confirm your new Vinyly email | change-email.html |

Variables are Supabase's: `{{ .ConfirmationURL }}`, `{{ .Email }}`,
`{{ .NewEmail }}`. Light design on purpose (dark emails render badly in many
mail apps); icon from https://vinyly.ai/apple-touch-icon.png.
