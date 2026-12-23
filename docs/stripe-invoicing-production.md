# Stripe invoicing production launch

The Eden RFQ Worker has dedicated invoice credentials; the existing Stripe Checkout Worker and its credentials are unchanged. Stripe test and live credentials are never interchangeable.

## Worker settings

- `STRIPE_INVOICING_ENABLED`: controls **new invoice issuance** and admin billing actions.
- `STRIPE_INVOICE_MODE`: keep `test` until launch authorization; `live` requires the dedicated live restricted key and live webhook secret.
- `STRIPE_INVOICE_KEY` (secret): existing sandbox restricted key.
- `STRIPE_INVOICE_WEBHOOK_SECRET` (secret): existing sandbox webhook signing secret.
- `STRIPE_INVOICE_LIVE_KEY` (secret): live restricted key, scoped only to Customers (write), Invoices (write), Invoice Items (write if a separate permission), Payment Intents (read), Invoice Payments (read if separate), and Charges (read). Match the permissions that passed the sandbox integration test. Never put the key in GitHub, the frontend, or chat.
- `STRIPE_INVOICE_LIVE_WEBHOOK_SECRET` (secret): signing secret of the live endpoint.
- `STRIPE_INVOICE_AUTO_REMINDERS_ENABLED`: set `true` only after confirming the live account's one-off invoice reminder settings; only affects newly sent live invoices. Stripe's automatic advancement stays off until explicit send has succeeded. If reminder activation fails, review the invoice in Stripe; don't send another invoice.

## Webhook destinations

Sandbox: `https://eden-rfq-intake.sales-30d.workers.dev/api/stripe-invoices/webhook`.

Live: `https://eden-rfq-intake.sales-30d.workers.dev/api/stripe-invoices/live/webhook`.

Use the pinned Stripe API version 2026-12-16.endive and corresponding snapshot events: invoice.finalized, invoice.sent, invoice.updated, invoice.paid, invoice.payment_failed, invoice.voided, invoice.marked_uncollectible, credit_note.created, credit_note.updated, credit_note.voided, charge.refunded, charge.dispute.created, charge.dispute.updated, charge.dispute.closed. Check against the existing sandbox destination's exact event set. Each route verifies the appropriate signing secret and event mode before reading Stripe. Reconciliation can continue even when issuance is disabled. A configured unsigned request must return 400.

## Stripe Dashboard review (live account)

- Verify company display name, support email (sales@edenindustrialsystems.com), website (edenindustrialsystems.com), and use the approved EIS brand logo and colors. Do not publish a private home address without approval.
- Review invoice defaults: USD, explicit payment terms per accepted quote, hosted payment link, PDF, receipt on successful payment, no automatic write-off of underpayments.
- Offer eligible card and ACH payment methods for B2B orders, subject to Stripe availability and verification. Avoid enabling unrelated payment methods on existing checkout without reviewing its impact.
- Recommended one-off invoice reminders: on the due date, 7 and 14 days after due, where available. Keep invoice status past due; no automatic collection or write-off for send-invoice terms. Review account-wide impact before changing settings.
- Confirm receipt/sender settings and test email with an authorized EIS address; do not send invoices to real customers during validation.

## Activate only after approval (Phase 7F)

Verify live key permissions, signed webhook delivery, billing settings, tax treatment and exemptions, approval drawing, and terms. Do not enable automatic tax on the current accepted-quote flow: sales tax is an explicitly confirmed quote amount, not calculated by Stripe. Tax review is Phase 7D. Review sandbox records separately. Switch issuance to live only after the launch checklist is approved.
