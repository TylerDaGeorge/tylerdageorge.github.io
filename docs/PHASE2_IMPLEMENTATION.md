# EIS website — Phase 2 CET implementation
Date: December 2026
Branch: `phase2-cet-experience-20261214`
Status: Implemented for review; not production-released.

## Implemented
- CET-first product page with deep forest green / white presentation and dedicated responsive styling.
- Default 48 W × 24 D × 30 H Type 304 solid-top table and second standard 72 W × 30 D × 30 H model.
- Customer-facing construction details: 18-ga brushed Type 304 worksurface, 16-ga Type 304 framing, 2 × 2 in. tubing, removable legs, nylon-padded levelers.
- Standard size presets, preserved existing catalog price values, status indicators for engineering-review configurations.
- The price catalog `tables/cet-prices.json` remains unchanged; quantity tiers 1-5 used when available.
- Quantity 6+ goes to project quote without silently resetting quantity.
- Perforated and 316L stay quote-only; other dimensions are explicitly under engineering review.
- Invalid quantity is caught in the configurator and quote form.
- Deep-link selection restoration, quote URL carrying SKU, size/material/top/quantity and optional equipment estimate.
- Optional interactive 3D with static CAD default and fallback if 3D unavailable.
- Printable/save-as-PDF configuration summary.
- Concise CET quote form (Formspree endpoint unchanged) and conditional CSC/chamber questions.
- CET quote quantity populates correctly; changing quote quantity invalidates the old equipment estimate.
- Resources page updated with two Rev A drawing identifiers and accurate summary label.
- Approved engineering product record: `docs/CET_PRODUCT_RECORD.md`.

## Source documentation
- 48 W × 24 D × 30 H: Drawing **100482430 Rev A** and assembly instructions (user-supplied PDF); CAD approximate weight 65 lb.
- 72 W × 30 D × 30 H: Drawing **000018 Rev A** (user-supplied PDF); drawing weight not populated.
- PDFs are **not** included in this website branch as public downloadable assets. Drawing request links remain the customer-facing route until publication is separately approved.

## Code checks performed
- Balanced structural tags across the changed HTML pages.
- Static JavaScript syntax parsing for CET logic, optional Three.js module and quote form.
- Checked all CET JavaScript element IDs and quote-form element IDs exist in HTML.
- Confirmed existing price catalog includes both standard SKUs:
  - CET-ST-SST-48Wx24Dx30H quantity 1: **$1,245**.
  - CET-ST-SST-72Wx30Dx30H quantity 1: **$1,465**.
- Tested configurator with mocked DOM: default SKU/price, 72-inch preset, quantity six, perforated quote-only, invalid quantity.
- Tested quote prefill with mocked DOM: quantity transfer, size/SKU, estimate change after quantity edit, CET-only sections, CSC selection switch.
- Confirmed live Formspree endpoint remains in the quote page source.
- Customer-facing test checkout and freight estimation removed from CET page (existing worker backend left unchanged).

## Release checks requiring a browser / authorized manual operation
- Visually review desktop, tablet and mobile CET and quote pages.
- Verify static preview and WebGL optional view using a browser with GPU/WebGL.
- Test 3D failure fallback with blocked imports / WebGL disabled.
- Test Print / Save Configuration Summary, including page fit.
- Confirm customer PDF documents to host, and approve any content intended for public download.
- Verify an authorized Formspree submission reaches the destination email; do not send synthetic leads without authorization.
- Check CSС quote request flow and mobile interaction.
- Recheck all affected CTAs, keyboard navigation, viewports, pricing and normal quote completion before merging.

## Acceptance checklist
- [x] Phase 2 branch code complete for review.
- [x] Default standard and second size represented.
- [x] Pricing preserved and freight excluded from equipment subtotal.
- [x] CET quote carries quantity and configuration.
- [x] CSC form fields remain available for CSC.
- [x] No public direct-test-checkout UI on CET.
- [ ] Browser visual and print QA.
- [ ] WebGL fallback QA in an actual browser.
- [ ] Authorized live form delivery QA.
- [ ] Public drawing download publication decision.
- [ ] Production merge and deployment.
