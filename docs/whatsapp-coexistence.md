# LKFM WhatsApp Coexistence — own system, A–Z

Official Meta feature: **onboard WhatsApp Business app users** ("coexistence").
The same number stays in the WhatsApp Business app on the staff phone AND
connects to the Cloud API, so LKFM's own admin/AI sees and answers chats.
This is how Horekmart-type platforms work; LKFM becomes its own
**Meta Tech Provider** instead of depending on a third-party inbox.
Never use unofficial WhatsApp Web/Baileys automation on the main number.

## What is already built in this repo

- `apps/api/src/whatsapp/` — webhook (verify handshake + `X-Hub-Signature-256`
  on the raw body), ingest for `messages`, `smb_message_echoes` (staff app
  replies → AI auto-pause 24h), `history` (180-day backfill, never bumps
  unread/automation), `smb_app_state_sync` (contacts), statuses,
  `account_update`, template status. Idempotent on `wamid`; raw payloads kept
  in `whatsapp.webhook_event` for replay.
- Admin inbox API + UI (`/admin/whatsapp`, permission `whatsapp.manage`):
  conversations, thread, reply (24-hour window enforced), template send
  (opt-out enforced), AI pause/resume, Embedded Signup connect button
  (`featureType: whatsapp_business_app_onboarding`), status.
- Embedded Signup completion server-side: code exchange → subscribe app to
  WABA → store account with AES-256-GCM encrypted token → immediately request
  contacts + history sync (Meta: once only, within 24 hours of onboarding).
- Migration `0093_whatsapp_coexistence` (schema `whatsapp`), runtime grants,
  contracts in `packages/contracts/src/whatsapp`.
- Feature is inert until env vars are set and a number is connected.

## Environment variables (server, never commit values)

| Variable | Where it comes from |
| --- | --- |
| `WHATSAPP_APP_ID` | Meta app dashboard |
| `WHATSAPP_APP_SECRET` | Meta app dashboard → Settings → Basic |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Any long random string you invent; same value in Meta webhook config |
| `WHATSAPP_TOKEN_ENCRYPTION_KEY` | Base64 32-byte key: `openssl rand -base64 32` |
| `WHATSAPP_GRAPH_VERSION` | Optional, default `v22.0` |
| `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` | Optional fallback if not using Embedded Signup storage |
| `NEXT_PUBLIC_WHATSAPP_APP_ID` | Same app ID, for the admin connect button |
| `NEXT_PUBLIC_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID` | Embedded Signup configuration ID from the app dashboard |

Webhook callback URL: `https://lkfashionmart.com/api/v1/whatsapp/webhook`
Subscribe fields: `messages`, `smb_message_echoes`, `history`,
`smb_app_state_sync`, `account_update`, `message_template_status_update`.

## Meta setup, in order (account actions — browser/user)

1. **Meta app**: developers.facebook.com → Create app → use case
   "Connect with customers through WhatsApp" → connect LKFM business
   portfolio (business_id 4541057806179625). Add app icon, privacy policy URL
   (`https://lkfashionmart.com/privacy-policy` — verify it exists; App Review
   requires it), category.
2. **Business Verification** for the portfolio (name, Zamzam Tower address,
   public phone 01894948009, lkfashionmart.official@gmail.com, website;
   trade licence/documents if Meta asks). Required before App Review.
3. **Tech Provider onboarding**: App Dashboard → Use cases → Customize →
   WhatsApp → Tech Provider onboarding → verify business → App Review.
4. **App Review — Advanced Access** for `whatsapp_business_messaging` and
   `whatsapp_business_management`. Each needs a written explanation and a
   video: (a) message sent from LKFM admin inbox arriving in WhatsApp,
   (b) template created (WhatsApp Manager recording accepted). Ask only for
   these two permissions. Average turnaround ~24 hours, up to a week.
5. **Embedded Signup configuration**: create a configuration for WhatsApp,
   note its ID → `NEXT_PUBLIC_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID`.
6. **Webhook**: WhatsApp → Configuration → callback URL + verify token above,
   subscribe the fields listed. Deploy this code + env first so verification
   succeeds.
7. **Payment method** on the WABA (Meta bills USD; Bangladesh service/utility
   ≈ $0.0037/message, first 1,000 service replies/month free, marketing
   ≈ $0.0732 — avoid marketing broadcasts initially).
8. **Test on a secondary number first**: put it in WhatsApp Business app
   2.24.17+, Admin → WhatsApp → Connect, approve in the app (official Meta
   message → Connect → share history → code/QR). Verify: inbound appears,
   staff phone reply appears and pauses AI, admin reply arrives, template
   send works outside the window.
9. **Connect the main number 01894948009** the same way. Contacts/history
   sync is requested automatically on completion; do not delay.
10. **Templates** (utility first, Bangla + English): order confirmation,
    shipped/Pathao tracking, delivery attempt, COD reminder, review request.
    Marketing only with explicit opt-in; STOP is honoured in code.

## Coexistence limits to plan around

- Fixed throughput 20 messages/second. Primary phone inactive ~14 days →
  Meta disconnects; keep the staff phone active, check Admin → WhatsApp.
- App loses broadcast lists (read-only), disappearing/view-once, live
  location. Groups/calls/catalog/labels/quick replies/status stay app-only.
- Linked devices unlink at onboarding; re-link after. WhatsApp for
  Windows/WearOS unsupported.
- Manual app replies are free but do not open/extend the 24-hour API window;
  first API reply outside the window must be a template.
- History: up to 180 days of 1:1 chats, requested once within 24 hours.
- Offboarding is in the app; `account_update` `PARTNER_REMOVED` marks the
  account disconnected here. Provider migration for coexistence numbers is
  not smooth — do not onboard the main number to a random platform first.

## AI assistant phase (next, after connection verified)

Full spec: [whatsapp-ai-sales-assistant.md](./whatsapp-ai-sales-assistant.md)
— human-like sales/order-taking (not a generic FAQ bot), trained from
anonymised real chats with a staff feedback loop, replies only from live DB
via tools, staged rollout with gates. AI is **not built or enabled yet**
(2026-12-24).

## Status snapshot (2026-12-24)

- Meta app "LK Fashion Mart" created (App ID 1689320932929064), WhatsApp
  use case, Tech Provider confirmed, basic settings saved, unpublished.
- Business Verification blocked: trade licence/documents not ready yet.
  App Review, Embedded Signup config, webhook, WABA payment, and number
  connection wait behind verification. Test on a secondary number first.
