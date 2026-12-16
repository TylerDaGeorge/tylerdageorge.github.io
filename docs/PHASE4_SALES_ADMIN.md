# Phase 4 — Eden Sales Administration (RFQs → quotes → orders)

Implementation: PR #67, `phase4-sales-admin-quotes-orders-20261215`  
State: Phase 4 administration is deployed for owner testing; the three release refinements are staged in PR #67. Additive D1 migration 0004 and test classifications have been applied. Merge/redeploy only after PDF visual QA and tests.

## Owner access
- Open **https://eden-rfq-intake.sales-30d.workers.dev/admin/**.
- Select **Email a sign-in code**. A one-use eight-digit code is sent to `sales@edenindustrialsystems.com`.
- Enter the code and select **Sign in**. Codes expire in ten minutes; after five incorrect attempts, request a fresh code.
- Signed-in sessions expire after 12 hours. Use **Sign out** when done.
- Admin data is returned only after a valid, server-side session cookie is confirmed. API routes cannot be read without authentication. Requests that modify data also require a same-origin browser request.

## 4A — RFQ dashboard
- View the latest RFQs and internal sales orders in one page.
- Open an RFQ to inspect original customer contact, delivery details, notes, SKUs, quantities and option details.
- View previous quote versions linked to each RFQ.
- The original customer RFQ remains in D1; this interface does **not** edit customer-submitted original line items.

## 4B — Quote builder
- From an RFQ, select **Create quotation draft**.
- Eden quotation IDs use `EIS-Q-<RFQ ID>`, with revision A, B, C, etc. Quote revision A begins at revision index 0.
- Edit descriptions, quantities, unit **selling** prices, and optional internal unit costs.
- Enter freight, fees, tax, discount, lead time, payment terms, delivery terms, optional customer notes and internal notes.
- Calculations use integer cents and a server-computed total.
- Save draft before approval. Review/Download PDF.
- Refined letter-size PDF uses a forest-green masthead, customer/quote metadata, aligned columns, pagination, a clear total, acceptance guidance, and consistent footers. Zero discounts do not display as negative $0.00.
- Draft PDFs say **DRAFT - NOT ISSUED** (non-test drafts); test PDFs are prominently marked as non-purchasable. The emailed approved PDF is not marked draft.
- No pricing is inferred from a request or an external quote. Owner must supply and approve values.
- Costs and internal notes never appear in the customer-facing PDF.

## 4C — Send and track
- **Email approved quote PDF** sends the finished PDF attachment to the RFQ's original email after an explicit confirmation.
- Required before sending: nonzero unit prices, valid-until date, lead time and payment terms.
- Uses Resend via the existing verified Worker mail credentials. A `sent` status means the email provider accepted the email, **not** that inbox delivery is proven.
- Once sent, the quote is immutable. A revision creates a new draft, while the previous version stays in the audit log as superseded.
- Record accepted, declined or expired manually, based on genuine customer communications.
- An acceptance click is an internal record only; the customer's emailed PO or written acceptance is still required.

## 4D — Sales order conversion
- Only `accepted` quotes can be converted into a sales order.
- An order requires a customer PO reference plus the owner's **manual** confirmation that payment was recorded or credit terms were approved. Manual payment recording is **not Stripe verification**.
- Conversion creates an internal sales order with a frozen copy of quoted lines, total, PO, and payment gate. The dedicated `payment_verification` field distinguishes `unverified` (legacy/default), `manual_recorded`, and `stripe_verified` (reserved for a future trusted Stripe integration). The browser cannot claim `stripe_verified`.
- Order IDs: `EIS-SO-000001`, `EIS-SO-000002`, etc.
- Status path: pending → in production → ready to ship → shipped → completed, with cancellation allowed before shipping.
- Converting an accepted quote twice returns the existing order, not a duplicate.
- **The order is an internal D1 sales order**. It does not charge a credit card, create a Stripe Checkout session, generate an invoice, or synchronize to the separate Stripe fulfillment/order DB. Connecting those actions requires a separate, approved integration.

## Security and operations
- All admin customer data and actions are hosted under the **same-origin /admin/** route on the existing RFQ Worker, never through Google Sheets or a public static admin page.
- 48-byte private authentication secret in Cloudflare Worker settings; never stored in source control.
- Passwordless email codes are HMAC-hashed, expire after ten minutes, are rate limited, and are discarded upon successful verification.
- Browser receives only a secure, HttpOnly, SameSite=Strict cookie. The server stores a SHA-256 hash of the session ID.
- All write endpoints verify the request origin and content type; admin responses are uncached and disallow iframe embedding.
- Admin PDF generation uses only stored quote values; customer inputs are escaped to prevent PDF syntax injection.
- Automatic email sends use idempotency keys and explicit admin clicks. Failed quote sends return an error and remain retryable.
- D1 migrations 0003 and 0004 are additive. Migration 0004 adds the RFQ `is_test` flag and the order `payment_verification` field. Existing payment flags are marked `unverified`, never silently upgraded.
- Public customer `/api/rfqs` intake, Turnstile, notification retry and Stripe checkout resources are not changed.
- Keep the sign-in email inbox secure with account two-factor authentication.
- Contact and RFQ data are business records; define a retention/deletion process before wider access.

## Test records and sample-order safety
- Only an authenticated admin can mark an RFQ as **TEST**. This is intentionally one-way in the UI; reclassification requires explicit database review.
- That flag follows linked quotations and sales orders automatically: the dashboard displays TEST labels, quote PDFs and emails carry test warnings, and test orders cannot enter production or shipping.
- Known records RFQ #000001 and RFQ #000002 were marked as tests only after checking their company/name fields. Sales order EIS-SO-000001 is cancelled and remains clearly marked TEST.
- Order #000001's legacy "paid" flag is **UNVERIFIED**. This is not evidence of a charge, Stripe transaction, or settled payment.
- The active sales dashboard separates real RFQs from test RFQs. Never delete production records to hide test data.

## Testing and release
- CI: `node --test tests/quote-basket.test.cjs tests/rfq-worker.test.mjs tests/sales-admin.test.mjs`. The workflow also generates three representative PDFs as a downloadable test artifact for visual review.
- Tests cover unauthorized reads, invalid origin, OTP login/logout, draft save, price calculations, multi-page PDF, approved quote send, revision, accepted order creation, duplicate order prevention, and invalid status transitions.
- The tests run against **in-memory SQLite** and **mocked email**; they do not send customers real messages or create sales orders in production. New cases cover TEST inheritance, manual versus Stripe verification, blocking TEST production, PDF content, and safe cancellation.
- Operator browser smoke test: sign in, open RFQ #2, inspect its TEST label and existing quote PDF, verify order #1 shows CANCELLED and UNVERIFIED; do not re-email an existing quote to an unapproved destination.
- To test email without contacting customers, create an internal RFQ using the business sales inbox as buyer; mark it as test and close it afterward.
- Don't merge or call this a fully released quote-sales automation until a private login and browser/PDF test is verified.

## Recovery and rollback
- The admin authentication secret can be disabled to make all sensitive admin API endpoints return 503. This does not shut off customer RFQ intake.
- Restore the previous standalone RFQ Worker code if necessary, preserving the existing D1 bindings and the public RFQ secret values.
- Do not delete the new D1 tables during code rollback; quotation and sales order records must be retained.
- When implementing the postponed Google Sheets Sales Command Center integration, use RFQ IDs to deduplicate and keep D1 authoritative.

## PDF reproducibility note
The service regenerates quote PDFs on download. Documents emailed before the redesigned renderer retain their original attached appearance in recipients' email; downloading the same historical quote after deployment uses the new layout. If exact byte-for-byte archival is required, a later iteration should store the issued PDF as an immutable R2 object at send time.
