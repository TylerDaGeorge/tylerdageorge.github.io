# EIS Phase 3D — RFQ production readiness and activation
December 15, 2026 · Phase 3D plan and implementation log
Status: Engineering hardening CI passed; hardened Worker uploaded and five-minute retry cron configured. Customer-facing automatic RFQ intake remains intentionally OFF.

## Objective
A customer can configure two CET variants and a CSC, submit a single RFQ, receive one reference only after durable database storage, and Eden can retrieve every line and receive a reliable notification. The Stripe payment and orders systems must remain isolated.

## Baseline
- Phase 3A/B and 3C merged into `main` in PRs #63 and #64.
- Public website uses GitHub Pages, basket localStorage, and a guarded `/quote-request/` form.
- `eden-rfq-intake` Cloudflare Worker uses dedicated D1 `eden-rfq-intake` (UUID `6df5580a-7685-45ec-9127-c8cb4061b6a3`).
- `eden-stripe-checkout` and `eden-stripe-orders` are separate resources.
- RFQ backend requires a valid site challenge; submission was disabled due to unconfigured email and Turnstile.

## Phase 3D tasks and acceptance
### 3D.1 — Security and operational preflight
- [x] Confirm live Cloudflare account has dedicated Worker and D1 binding and does not mix with checkout.
- [x] Inspect Turnstile widgets, Worker secret names, and sending service status.
- [x] Create a Turnstile widget for `edenindustrialsystems.com` and `www.edenindustrialsystems.com` and bind its private secret to the RFQ Worker. Do not publish secret.
- [x] Publish only its public site key in `assets/js/rfq-config.js` while leaving `enabled:false`.
- [x] Require hostname `edenindustrialsystems.com` or `www.edenindustrialsystems.com` and action `rfq_submit` in server-side Siteverify validation.
- [x] Add server-side `RFQ_ENABLED='true'` gate and require verified mail sender secrets; fail closed on absent settings.
- [ ] Establish and verify mail provider identity and end-to-end delivery; **Resend `MAIL_API_KEY` and `MAIL_FROM` are not configured**.
- [ ] Review/approve data retention (D1 stores name, company, email, phone, quote notes).

### 3D.2 — Reliable storage and notification
- [x] Preserve idempotent retries: same submission key and identical content return same reference.
- [x] Add D1 migration `0002_notification_retry.sql`: attempts, claim lease, next attempt date.
- [x] Add atomic email notification claiming to prevent duplicate sends on concurrent retries.
- [x] Add Resend `Idempotency-Key` header (provider de-duplicates a retry within its documented window).
- [x] Add exponential retry scheduling and a `scheduled` handler for pending/failed notifications.
- [x] Configure the Cloudflare Cron Trigger every five minutes; the configured schedule was read back successfully. Actual retry delivery remains unverified without mail credentials.
- [ ] Implement an operator procedure for any RFQ that reaches six failed notifications.
- [ ] Verify a *real* successful mail notification arrives at `sales@edenindustrialsystems.com`.

### 3D.3 — Test coverage and CI
- [x] Add dependency-free Node 22 tests using in-memory SQLite, mock Siteverify and mock Resend.
- [x] Test valid multi-item submission, bad origin, missing token, invalid host/action, malformed SKU/options/quantity, idempotent replay, same-key conflict, concurrent identical requests, notification failure and cron retry.
- [x] Add GitHub Actions workflow for PR/push checks alongside existing basket tests.
- [x] GitHub Actions RFQ quality checks passed (workflow run 49612260532).
- [ ] Run live Worker health check on a verified stage/public route. Cloudflare returned HTTP 500 (code 10013) when enabling workers.dev; a subsequent read confirmed the subdomain remains disabled.
- [ ] Test actual Turnstile on desktop and mobile; test expiry and network failure.
- [ ] Browser QA at narrow phone, tablet and desktop widths for basket, configurators, and RFQ form.
- [ ] Keyboard-only navigation, live error announcements, and submit/button focus checks.
- [ ] Authorized end-to-end **test-only** RFQ with no customer PII, and confirm D1 row and email.

### 3D.4 — Controlled activation
- [ ] Verify HTTPS route and set actual RFQ API URL (do not guess workers.dev account subdomain).
- [ ] Enable Worker-side `RFQ_ENABLED=true` only when Turnstile, email, access, and test pass.
- [ ] Switch `assets/js/rfq-config.js` to `enabled:true` only after server gate is live, and replace interim basket copy.
- [ ] Keep the single-item Formspree route and manual basket email path as fallback.
- [ ] Verify one submitted basket clears only on stored success, and failed requests retain the basket.
- [ ] Confirm no Stripe or order DB regressions.

## Why activation is paused
Hardened Worker source is uploaded with its RFQ D1 and Turnstile bindings verified. Its workers.dev subdomain is still disabled. The Resend sender has not been verified and the Worker lacks mail credentials. New submissions are **blocked** until email is configured, preventing unseen inquiries. This is a deliberate release gate, not a failed build.

## Rollback
1. Set the website `enabled:false`; the multi-item submit CTA hides while manual basket email and single-item quotes continue.
2. Set Worker `RFQ_ENABLED=false` (or remove it); requests fail closed with 503.
3. Do not delete the RFQ D1 database, since existing inquiries must remain retrievable.
4. Verify sales mail is still receiving the legacy Formspree submissions.
5. Fix and retest before re-enabling. Stripe/checkout remain untouched.

## Operations (database read-only)
```sql
SELECT printf('EIS-RFQ-%06d',id) AS reference, created_at, company, status,
       notification_status, notification_attempts, notification_next_attempt_at
FROM rfqs ORDER BY id DESC LIMIT 25;
```
```sql
SELECT printf('EIS-RFQ-%06d',id) AS reference, company, notification_status, notification_attempts
FROM rfqs WHERE notification_status!='sent' ORDER BY created_at;
```

For a notification marked `failed` with six attempts, check email provider and manually set
`notification_attempts=0, notification_next_attempt_at=NULL, notification_claimed_until=NULL`
on the specific RFQ only after diagnosing the failure; scheduled retry can then resume. Avoid blindly resetting all records.

## Release definition
**Done** only after CI, full checkout-isolation regression, verified email delivery, live test RFQ, Turnstile security, and browser/mobile QA all pass. Until then mark Phase 3D as "implemented but not activated."
