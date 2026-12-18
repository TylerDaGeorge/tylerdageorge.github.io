# Eden RFQ Intake — Phase 3C (staged, not publicly enabled)

This is a **separate** Cloudflare Worker and D1 database for multi-item RFQs. The existing `eden-stripe-checkout` Worker and `eden-stripe-orders` database remain unchanged.

## Environment
- Worker name: `eden-rfq-intake` (uploaded to Cloudflare; one deployment; **workers.dev subdomain disabled**, not publicly accessible)
- D1 database: `eden-rfq-intake` (created; ID `6df5580a-7685-45ec-9127-c8cb4061b6a3`)
- Worker binding: `RFQ_DB` → this **dedicated** database only (plus private `TURNSTILE_SECRET_KEY`)
- Source entry: `rfq-worker/src/index.js`
- Schema migrations: `0001_create_rfqs.sql` and `0002_notification_retry.sql` (both applied to dedicated DB)
- UI: `/quote-request/` (remains inaccessible from normal basket flow until enabled)
- Public client config: `assets/js/rfq-config.js` starts with `enabled:false` and an empty Turnstile site key.

## Phase 3D state (December 15, 2026)
- Hardened Worker uploaded with strict inheritance of the private Turnstile secret; RFQ D1 binding verified.
- Turnstile widget is provisioned for the two Eden hostnames; public site key is in frontend config, but `enabled:false` is still in effect.
- Migration `0002_notification_retry.sql` applied to dedicated RFQ D1. Cron `*/5 * * * *` configured (pending real notification delivery tests).
- GitHub Actions RFQ quality checks passed in PR #65, run `49612260532`.
- Cloudflare returned HTTP 500 when enabling workers.dev; subsequent read confirmed its subdomain is **still disabled**. No live health verification has occurred.
- Worker requires `RFQ_ENABLED=true`, `MAIL_API_KEY`, `MAIL_FROM`, and `TURNSTILE_SECRET_KEY` to accept any new requests.
- Resend credentials are not configured; no notification was sent.

## Activation requirements
1. The Worker is uploaded with the `RFQ_DB` binding verified against the dedicated D1 database. Before activation, enable an approved staging/public route, verify `GET /health`, and test the API end to end.
2. Register a Cloudflare Turnstile site key for `edenindustrialsystems.com`. Configure the **private** `TURNSTILE_SECRET_KEY` on the Worker; put only its public site key in `assets/js/rfq-config.js`.
3. Configure a verified email-sending identity and Worker secrets `MAIL_API_KEY` and `MAIL_FROM`. Set `RFQ_ENABLED=true` only after all tests pass. The current notification adapter sends through Resend. Before activating, authorize and verify the sender, and confirm delivery to `sales@edenindustrialsystems.com`.
4. Test two CET lines and one CSC using a staging hostname/site key. Verify DB rows, one reference, idempotent retry, notification status and customer confirmation.
5. Validate spam controls, accessibility, error states, failure recovery and data retention procedures.
6. Only after all checks succeed, set the public client config `enabled:true`, provide the real public site key, and reveal the new submit action in the quote basket.

## API
`POST /api/rfqs` requires a JSON body and valid `X-Turnstile-Token` for **new** RFQs. Allowed origins are only the Eden site hostnames. Existing idempotency keys return the same saved reference even when the original Turnstile token is no longer reusable.

```json
{
  "clientSubmissionId": "unique-client-uuid",
  "contact": {"name":"Jane Doe","company":"Example Manufacturing","email":"jane@example.com","phone":""},
  "destination": {"country":"US","postalCode":"55401"},
  "timeframe": "Next quarter",
  "notes": "",
  "items": [
    {"productFamily":"cet","sku":"CET-ST-SST-48Wx24Dx30H","quantity":2,
     "options":{"type":"ST","material":"SST","width":"48","depth":"24","height":"30"},"notes":""}
  ]
}
```

After D1 save: `{"reference":"EIS-RFQ-000001","submittedAt":"...","lineCount":1}`.

The RFQ reference derives from the dedicated D1 `rfqs.id` and is not promised to be gap-free. It is assigned **only** after persistence.

## Reliability / security
- All product options and the SKU are cross-validated server-side.
- CET accessory suffixes are `-1` (braked casters), `-2` (lower shelf), and `-1-2` (both). New website clients send the compatible base SKU, the suffixed `configuredSku`, and the generated accessory line note. This revision validates those fields and saves the configured SKU to D1. Old clients' accessory notes also receive canonical suffixes. The base SKU and original note remain in the idempotency hash so deployment does not break retries. Deploy the updated Worker to enable the suffix in newly saved RFQs and resulting formal quotes. Existing records are not rewritten.
- Server does not accept browser-supplied prices or freight amounts.
- `clientSubmissionId` enforces idempotency; a different request with the same key receives HTTP 409.
- D1 batch writes all line items transactionally. Customer success is contingent on the database record and complete expected line count.
- The basket is only cleared after confirmed success, never on request initiation.
- Notification success is separate from RFQ persistence; `notification_status` records pending, sent or failed. Failed notifications need an operator review/retry procedure before production.
- Contact details remain in D1; restrict admin access and implement a privacy and retention policy.
- Do not expose secrets in GitHub or the client config. Do not send test RFQs using real customer details.
- Do not enable public submission before Turnstile and verified notification delivery.
- Single-item Formspree RFQ and manual basket-email fallback stay active during staging.

## Operator status query (read-only)
```sql
SELECT id, created_at, company, status, notification_status
FROM rfqs ORDER BY id DESC LIMIT 25;
```

Notification attempts have an atomic lease and bounded retry count; the 5-minute cron checks for due failures. A provider API acceptance does not prove inbox delivery—verify it externally. No Stripe checkout routes, order rows or payment hooks are changed.
