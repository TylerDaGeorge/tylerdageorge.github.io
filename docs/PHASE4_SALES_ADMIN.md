# Phase 4 — Eden Sales Administration (RFQs → quotes → orders)

Implementation: PR #67, `phase4-sales-admin-quotes-orders-20261215`  
State: Phase 4 code, new database schema, and protected admin Worker are deployed for owner testing. GitHub PR remains unmerged until final owner review.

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
- Draft PDFs explicitly say **DRAFT - NOT ISSUED**. The quote email PDF omits that mark and includes the approved quote details.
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
- An order requires a customer PO reference plus the owner's confirmation of either **initial payment received** or **approved credit terms**.
- Conversion creates an internal sales order with a frozen copy of quoted lines, total, PO, and payment gate.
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
- D1 migration 0003 adds new tables without deleting or altering prior RFQ rows.
- Public customer `/api/rfqs` intake, Turnstile, notification retry and Stripe checkout resources are not changed.
- Keep the sign-in email inbox secure with account two-factor authentication.
- Contact and RFQ data are business records; define a retention/deletion process before wider access.

## Testing and release
- CI: `node --test tests/quote-basket.test.cjs tests/rfq-worker.test.mjs tests/sales-admin.test.mjs`.
- Tests cover unauthorized reads, invalid origin, OTP login/logout, draft save, price calculations, multi-page PDF, approved quote send, revision, accepted order creation, duplicate order prevention, and invalid status transitions.
- The tests run against **in-memory SQLite** and **mocked email**; they do not send customers real messages or create sales orders in production.
- Operator browser smoke test still required: sign in, open RFQ #2, create and save a **draft only**, inspect PDF, and **do not send a real quote** to an unapproved destination.
- To test email without contacting customers, create an internal RFQ using the business sales inbox as buyer; mark it as test and close it afterward.
- Don't merge or call this a fully released quote-sales automation until a private login and browser/PDF test is verified.

## Recovery and rollback
- The admin authentication secret can be disabled to make all sensitive admin API endpoints return 503. This does not shut off customer RFQ intake.
- Restore the previous standalone RFQ Worker code if necessary, preserving the existing D1 bindings and the public RFQ secret values.
- Do not delete the new D1 tables during code rollback; quotation and sales order records must be retained.
- When implementing the postponed Google Sheets Sales Command Center integration, use RFQ IDs to deduplicate and keep D1 authoritative.
