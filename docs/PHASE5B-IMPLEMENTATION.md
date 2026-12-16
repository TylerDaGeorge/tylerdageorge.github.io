# Phase 5B — Conversion and SEO incremental release

## Scope
CET-first site is retained as implemented. This release adds:
- Organization and CET Product JSON-LD without unsupported pricing, rating, availability or certification claims.
- Shared aggregate conversion events on customer-facing CET/RFQ routes.
- Success-only instrumentation for CET basket add and securely confirmed multi-item RFQ submission.

## Event contract
Events are dispatched as `eis:conversion` CustomEvents with a `detail.name` string. When a separate privacy-friendly analytics implementation exposes `window.plausible`, the same event names are forwarded. No analytics vendor is installed by this release, and no customer personal data is included.

Events: `cet_configurator_started`, `cet_summary_downloaded` (print/save invoked, **not** a verified completed download), `cet_quote_basket_added`, `quote_basket_opened`, `rfq_started`, `rfq_submitted`. The latter is emitted only after a valid RFQ reference is received from the server.

## Manual release QA — required before merge
1. Check homepage and CET product structured data with Google's Rich Results Test / Schema Markup Validator. Product rich results aren't guaranteed because this listing intentionally omits unsupported offer fields.
2. Open homepage, CET, basket, RFQ form and multi-item request on desktop/mobile. Verify navigation and no console errors.
3. Change CET type, material and dimensions; verify pricing and SKU unchanged, and a configurator-started event occurs.
4. Add a CET to basket and verify one `cet_quote_basket_added` event after success. Verify duplicate, edit and invalid quantity behavior.
5. Print/save the CET configuration summary; verify the existing print flow works.
6. Use a test RFQ submission with Turnstile. Verify backend returns EIS-RFQ reference and `rfq_submitted` fires only for success, not validation errors/retries. Check admin records and email notifications separately.
7. Regression-test checkout and shipping independently. These paths were intentionally not modified.
8. Confirm no customer names, emails, ZIP codes, quote notes, or SKU details are sent in analytics events.

## Deployment
Review the PR and browser-test against a branch preview before merging. Merge to main only after QA. Keep internal docs and unpublished product files out of public downloads.
