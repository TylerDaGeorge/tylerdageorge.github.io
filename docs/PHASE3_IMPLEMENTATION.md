# EIS Phase 3A / early 3B — Quote basket implementation
Date: December 15, 2026
Branch: `phase3-quote-basket-foundation-20261215`
Status: Implemented on feature branch for review; not merged or live.

## Implemented
- `assets/js/quote-basket.js`: shared, versioned client basket `eis.rfqBasket.v1`; 25-line maximum; 1–999 pieces/line; stable IDs; persistence across page reloads, options/notes validation, duplicate-line merging, explicit edit/update/remove/clear, graceful temporary-storage warning, and protection against silently overwriting invalid saved data.
- Shared header on nine existing public pages now links to `/quote-basket/` with a count of **distinct line items**, hiding the number when empty. The link remains usable without JavaScript.
- CET `/tables/`: **Add to Quote Basket** and **Update Quote Basket Item** when editing. Existing Request a Quote Now and print/copy actions remain intact. Saves SKU, top, material, W/D/H, quantity; never stores a quoted unit price as authoritative.
- CSC `/products/csc/`: same Add/Update actions. Restores the original options from a basket edit URL and retains original notes when editing. Existing chamber single-item RFQ route remains.
- `/quote-basket/`: responsive review page with each item displayed, quantity editing, item notes, edit roundtrip, remove, clear, standard CET equipment price estimates from **unchanged** existing catalog, quote-only CSC/nonstandard status, and safe empty state.
- The basket page uses **manual Email / Copy Details only**. This is intentionally **not** a successful online RFQ submission and does **not** invent a reference number; the customer must send the email. No basket is cleared merely by opening an email client.
- The existing Phase 2 single-item Formspree inquiry path is unchanged and remains the primary fallback.
- No changes to Stripe, D1 database, Cloudflare Worker, checkout or published prices.

## Client data contract
`{version:1, items:[{clientLineId,productFamily,sku,quantity,options,notes,addedAt,updatedAt}]}`
- CET options: type/material/width/depth/height.
- CSC options: width/depth/height/airflow/material/door/shelf/gauge.
- The key is `eis.rfqBasket.v1` in localStorage; no contact or payment details are stored.
- Identical configurations and identical notes consolidate quantities; differing line notes remain separate.
- Explicit `basket_edit` URL parameter maps to a stable existing line ID for update-in-place.
- Storage corruption is preserved and reported; only the user's deliberate Clear/Reset can overwrite that data.

## Validated
- Source JavaScript syntax checks: shared basket, basket page, CET and CSC scripts.
- Structural HTML tag balancing: CET, CSC and basket pages.
- CET and CSC new JavaScript selectors checked against page IDs.
- Shared basket simulated test passed: two distinct CETs + CSC across reload, duplicate quantity merge, separate notes, edit-in-place, quantity/notes modification, removal, invalid quantity, corruption preservation, and explicit reset.
- Reproducible Node tests checked in at `tests/quote-basket.test.cjs` (`node --test tests/quote-basket.test.cjs`). The automated Node suite should be run by CI or on a developer machine before release.

## Limitations and release gates
- Browser visual QA at phone/tablet/desktop widths is pending.
- Real cross-browser localStorage, WebGL interaction and DOM focus testing is pending.
- The interim email handoff depends on the customer's email client; it does not guarantee message delivery or create a stored RFQ.
- No automatic RFQ reference, backend intake, customer acknowledgement or sales notification exists yet.
- Do not replace the existing single-item quote form until the durable Phase 3C flow is verified.
- Re-run Phase 2 open checks (print/PDF, WebGL fallback, authorized Formspree delivery), plus new end-to-end basket edit/quantity tests.

## Phase 3C next
1. Inspect existing Cloudflare Worker/D1 and sales notification infrastructure, isolating RFQs from Stripe order routes.
2. Build `POST /api/rfqs` using server validation, unique ID and idempotency key; persist RFQ lines.
3. Connect the basket review to a single contact/delivery form, show a reference only after durable save.
4. Verify real notification to sales@edenindustrialsystems.com and recovery if email fails.
5. Remove manual-only interim language once the production system is reliable, retaining a deliberate fallback.
