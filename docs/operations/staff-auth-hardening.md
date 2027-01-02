# Staff auth hardening (P2-11)

- TOTP two-factor (Better Auth plugin): enroll from Account → Two-factor
  authentication (password, authenticator setup link, backup codes,
  confirm code). Sign-in asks for the code when enrolled. Enrollment is
  opt-in; owner enforces for staff after everyone enrolls.
- Email verification + password reset: sender activates only when
  `RESEND_API_KEY` and `EMAIL_FROM` are set (verified sending domain).
  Verification is required only when the sender exists AND
  `AUTH_REQUIRE_EMAIL_VERIFICATION=true` — no lockout before setup.
  Forgot-password is on the sign-in form either way.
- Sessions: 3 days (was 7), refreshed at most every 12 hours.
- New passwords: minimum 10 characters (existing passwords unchanged).
- Split roles: `catalog_editor` (catalog/inventory/reviews) and
  `order_operator` (orders/WhatsApp/checkout drafts/reviews) added.
  Broad `staff` unchanged; migrate people to narrow roles, then retire
  `staff` assignments.
