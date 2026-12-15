# Phase 3 — EIS multi-item quote basket and RFQ intake (Rev A)
Date: 2026-12-15
Status: Planned; not implemented.
Source: Phase 2 merged in PR #62 (commit a99480ef2bfd3a91ec97ccafb8daa8161a4bdbff).

## Goal
A buyer can configure multiple CETs, add them to a shared RFQ basket, optionally add a CSC, review and edit quantities, enter contact and delivery information once, and submit **one** RFQ. The buyer sees a unique request reference **only after the submission is saved**. Eden receives the complete structured request without manually combining emails or configurations.

This is a **request for quotation**, not a checkout, accepted order, deposit or purchase contract. No customer accounts and no payment collection.

## Current verified starting point
- CET: `/tables/` with `tables/cet.js`, valid catalog pricing loaded from `/tables/cet-prices.json`, and a single configured `/request-a-quote/?product=cet&...` link.
- CSC: `/products/csc/` and `/products/csc/configurator.js` generate a single configured quote link.
- Quote form: `/request-a-quote/` uses Formspree (`mqpzlqvb`) with CET/CSC conditional sections (`assets/js/quote-phase2.js`).
- No shared quote basket or browser persistence in the current CET configurator.
- An EIS Cloudflare Worker/D1 order system was built earlier, but its current access, schema and compatibility were **not** checked in the site repository. Verify before selecting an integration path.

## Buyer journey
1. Configure CET (default 48 W × 24 D × 30 H) or CSC.
2. Select **Add to Quote**. Show a brief confirmation and basket count; keep **Request a Quote** single-item shortcut working as a fallback.
3. Repeat for another size or product; selections stay intact.
4. Select **Quote Basket** in header and review all line items.
5. Change quantities, remove lines, return to edit a configuration, or add more.
6. Enter name, company, email, optional phone, destination country/postal code (or "not confirmed"), timeframe and optional notes once.
7. Select **Submit Quote Request**. Server validates and persists one RFQ with all lines, then returns a unique reference.
8. Display a confirmation page with the exact reference and submitted item summary. Send a notification to sales@edenindustrialsystems.com. Customer acknowledgement by email is optional until mail delivery has been verified.
9. Clear only the successfully submitted basket; a failed submission must preserve the data.

## Scope and explicit limits
In scope:
- CET and CSC configurations in one basket; CET first.
- Multiple line items (including repeated product families), per-line quantities, notes and modification.
- Persist basket in localStorage across page navigation/reload; no login.
- Distinguish fully documented standards from review-required CET configurations.
- One form for all lines, one reference, one internal notification.
- Basic server-side record keeping or a verified equivalent that guarantees an RFQ reference.
- Edit, remove, empty-basket, duplicate-item review and graceful failure states.
- Mobile/keyboard/accessibility testing and analytics event hooks that exclude personal data.
Out of scope:
- Payments/Stripe and freight calculation.
- Customer accounts, quote history portal and automated formal quoting.
- Inventory/lead-time commitment, customer pricing negotiation, auto-generated invoices.
- Separate CRM or full sales pipeline tool; existing sales tracker remains external.
- Publishing unreleased drawings or making unvalidated load claims.

## UI specifications
### Header
- Add a compact "Quote Basket (N)" utility to shared header, linking to `/quote-basket/`.
- N counts total distinct line items, not total pieces; explain this choice consistently.
- Accessible label and visual badge/counter; no additional top-level navigation dropdown.
- Works on desktop and mobile and degrades to a plain link without JS.

### Configurator actions
- CET primary action: **Add to Quote**.
- Secondary: **Request a Quote Now** for users ordering one configuration.
- Preserve Print/Save Summary and Copy SKU.
- CSC: add equivalent **Add to Quote** action; leave its existing quotation path available during rollout.
- After adding, display "Added to quote" with a **View Basket** link and keep controls usable.

### Basket page `/quote-basket/`
- Clear one-line cards: product family, SKU, configuration summary, quantity, edit, remove, and line-specific notes.
- Edit link opens the original configurator with all options and line identity for updating the existing basket entry rather than silently adding a second.
- When multiple identical configurations are added, prompt/merge as appropriate: identical immutable options + same notes can consolidate quantities; differing notes remain separate lines.
- Never infer or overwrite a custom configuration based on a standard SKU alone.
- Empty state: "No products added yet" with Configure a Table and Explore Chambers links.
- A single obvious **Continue to Request Quote** action.
- Show pricing status per line. Display approved catalog equipment estimates only where valid, with clear "Not a formal quote" language. A mixed/review-only basket must not show a misleading grand total.
- Keep freight/tax exclusions visible.

### Final request page
- Reuse the current `/request-a-quote/` styling and Formspree fallback where safe.
- On basket flow, display a read-only summary of all selected lines, with per-line quantity, notes and edit link.
- Customer details: name/company/email required; phone optional; destination country/postal code optional; timeframe optional; general notes optional.
- CSC-specific application questions are requested only when CSC is present; avoid duplicating those questions per CET.
- One submit, clear validation errors, focus error fields, and prevent duplicate submission clicks.

### Confirmation
- Show **RFQ reference** (example format `EIS-RFQ-000123`), submitted date, company (if appropriate), and item count.
- Explain that Eden will review and reply; never promise specific turnaround time without an approved policy.
- State no payment is collected and no order is placed.
- Provide contact email for follow-up and a Copy Reference control.

## Data model, client
Schema version `eis-rfq-basket-v1`; localStorage key with version (for example `eis.rfqBasket.v1`).
Each line: stable clientLineId, productFamily (cet/csc), sku (string), quantity (positive integer), options object, notes (text), addedAt and updatedAt. Price should be derived as a presentation-only estimate from current catalog data, not stored as authoritative revenue.
Allowed actions: add, increase/decrease qty, edit, delete, clear after success, load/migrate safely.
Guard corrupt/unrecognized browser data; warn rather than silently dropping selections. Do not store contact data in localStorage unless separately approved. No passwords, credit cards or sensitive manufacturing disclosures in basket storage.

## Server intake and uniqueness
Recommended: a small **separate** Cloudflare Worker RFQ endpoint with D1 persistence (or an isolated quote module/binding in the existing Worker *after* examining the currently deployed resources). Avoid changing production Stripe checkout routes.
Proposed `POST /api/rfqs` request:
- `clientSubmissionId`: idempotency key generated once per submit attempt.
- `contact`: name, company, email, optional phone.
- `destination`: optional country, postal code and receiving note.
- `timeframe`, `notes`.
- `items`: array of productFamily, sku, options, quantity, per-line notes.
Response on success: `{reference, submittedAt, lineCount}`, only after durable storage.
On repeat idempotency key, return same existing reference without duplicating.
Server-side validation: item limit, payload size, quantity integer, product family, allowed option codes, SKU-option consistency, text length, email and contact. **Never trust a client-supplied price**; optionally snapshot the approved server price catalog, or mark as "quote required".
Abuse controls: reasonable rate limits, honeypot and/or Cloudflare Turnstile when needed; server-side verification for any challenge used. Keep anti-spam controls from obstructing real inquiries.
Protect stored buyer data, restrict admin access, avoid publishing contact details in URLs, define a reasonable retention policy, and log errors without leaking personal data.

### Minimum persistent tables
- `rfqs`: internal primary key, unique reference, unique idempotency key, created_at, contact data, destination, notes, status.
- `rfq_lines`: rfq_id, line_no, product_family, sku, options_json, quantity, notes, pricing_status, optional price_snapshot.
- Minimal statuses: `new`, `reviewing`, `quoted`, `closed`. Status updates can stay manual initially.
The sales tracking sheet remains the one-person follow-up workflow; no parallel full CRM.

### Notifications and failure safety
- Persist the RFQ before claiming success.
- Deliver a concise, human-readable sales notification with reference, contact, grouped lines, notes and destination.
- If email delivery fails after persistence, the RFQ must remain retrievable and notification should be retried or visibly marked for manual follow-up. Do not show "submission failed" and cause a duplicate after durable acceptance.
- Acknowledgement email only when mail provider and deliverability are verified. If no reliable email integration is available initially, use a clear admin retrieval step rather than claiming notification was sent.
- Reuse Formspree only as a deliberate compatibility/fallback path, not as an unverified source of unique sequential RFQ numbers.

## Pricing and product rules
- CET current documented standards: `CET-ST-SST-48Wx24Dx30H` and `CET-ST-SST-72Wx30Dx30H`.
- Catalog remains `tables/cet-prices.json`. Do not change approved prices.
- CET PT, SSTL and other sizes are engineering-review items; quantity above 5 is project quote.
- Price includes worksurface, frame, legs, levelers, hardware and packaging supplies; freight/shipping/tax excluded.
- CSC is quote-only until explicit standard pricing/validation is approved.
- Total only when every line has valid, current, clearly qualified equipment pricing; otherwise display "Pricing confirmed with quotation" per line / at basket level.

## Proposed implementation packages
**3A — Basket foundation (5–7 hours)**
- Create shared `assets/js/quote-basket.js` with pure state operations, schema validation, persistence and migration tests.
- Add basket count to shared header templates; preserve accessibility.
- Add "Add to Quote" CET and CSC actions with success feedback.
Acceptance: add two different CETs + CSC, navigate and reload without losing basket; edit/remove preserves other lines.

**3B — Basket and review UI (4–6 hours)**
- Build `/quote-basket/index.html` and scoped green CSS.
- Quantity edits, line notes, editing round-trip, empty state, current-price status.
Acceptance: user reviews each of 3 lines correctly on mobile and desktop; no false grand total.

**3C — One-step RFQ intake (7–11 hours)**
- Inspect live Worker/D1 architecture. Create isolated RFQ endpoint, schema migration and idempotent submission.
- Connect review page to streamlined form and confirmation screen; integrate reliable sales notification.
- Retain single-item quote link as fallback until the multi-item path is proven.
Acceptance: two simultaneous submits cannot generate duplicate RFQs; a failed network request leaves the basket intact; repeat attempt returns the same reference.

**3D — QA and release (4–6 hours)**
- Browser QA across 390/768/1440 px, keyboard and screen readers where practical.
- CET/CSC option handoff, invalid quantities, old quote links, stale catalogs, offline/localStorage disabled, duplicate clicks, spam controls.
- Authorized end-to-end submission and sales email validation.
- Production deploy and monitor first real requests; clear basket only on successful response.
Acceptance: all critical flows verified; no Stripe/order regressions.

**Estimated focused effort: ~20–30 hours**, excluding significant work to repair or provision notification infrastructure. Re-estimate after examining live Worker/D1 bindings.

## PR and deployment order
1. PR3A: basket model + shared header + configurator Add to Quote buttons.
2. PR3B: basket review and persistent editing.
3. PR3C: RFQ persistence, unique reference, notifications and form confirmation.
4. PR3D: accessibility, regression tests, edge cases and rollout cleanup.
Keep the single-item quote path functional throughout. Do not switch public CTA entirely until PR3C's persistence and notification flow is tested.

## Required decisions / preflight
- Confirm access and design of currently deployed Cloudflare Worker/D1; keep checkout systems isolated.
- Confirm which notification delivery mechanism is currently supported/verified.
- Decide whether a basket should show approved equipment estimates (recommended: yes, clearly labeled) or quote-only status for all lines.
- Confirm whether RFQ reference should be sequential `EIS-RFQ-000123` or opaque, both unique server-side.
- Confirm published customer privacy and data retention policy before collecting/storing contact details in the new backend.
- Do not publish CAD PDF files until their final distribution versions are approved.

## Definition of done
A buyer can add CET and CSC products, edit and remove configurations, keep a basket across navigation, submit one request, receive one persistent RFQ reference, and contact Eden about it. Eden can retrieve the same complete RFQ without chasing separate form messages. No payment, unverified claims or phantom success notifications.
