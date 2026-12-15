# Phase 1 implementation — green website foundation

**Date:** December 14, 2026  
**Scope:** The approved CET-first website foundation, using the existing static site and approved green direction. Production release is a separate merge/deployment step.

## Delivered experience

The homepage now leads with Clean Environment Tables. Visitors can configure a table, compare solid and perforated work surfaces, review construction and application information, and request a custom quote. CSC remains accessible as the secondary product with its existing prototype and application qualifications.

- Rebuilt the homepage and product overview around the current CET priority.
- Added Resources, About, and a helpful 404 page with actual destinations.
- Applied a shared green header, footer, typography, controls and focus treatment across nine customer pages.
- Preserved the existing CET and CSC configuration tools and their quote handoffs.
- Used the existing approved logo, CAD views, and application imagery. Corrected the perforated-table card to use the actual perforated CAD asset.
- Updated sitemap, page metadata, and indexing directives. The order admin now has `noindex,nofollow`; this is an indexing instruction, not access control.
- Recorded the approved December direction in project documentation so future work does not revert to the earlier CSC-first layout.

## Design and maintenance

Preview captures: [desktop homepage](previews/phase1-home-desktop.jpg) · [mobile homepage](previews/phase1-home-mobile.jpg).

| File | Responsibility |
| --- | --- |
| `assets/css/tokens.css` | Color, typography, width, spacing and component tokens |
| `assets/css/base.css` | Base layout, type, focus, reduced motion and content defaults |
| `assets/css/components.css` | Navigation, buttons, cards and footer |
| `assets/css/legacy-theme.css` | Shared green theme for existing product and form layouts |
| `assets/css/home.css` | Homepage and product overview |
| `assets/css/support.css` | Resources, About and 404 |
| `partials/header.html`, `partials/footer.html` | Authoritative shared shell |
| `scripts/sync-shell.py` | Writes the shell and appropriate styles into the nine static pages |

Run `python3 scripts/sync-shell.py` after editing a partial. Commit the generated HTML with it. Run `python3 scripts/sync-shell.py --check` to detect drift. Header and footer content is present in the HTML without runtime injection.

The enhanced mobile menu opens with the button or Arrow Down, closes with Escape, outside interaction or link selection, and returns focus to the button when appropriate. Navigation remains visible when JavaScript is unavailable. CSS and JavaScript use the same 1099px compact-navigation breakpoint.

## Verification record

Verification uses the actual pages in a managed browser preview and static source checks; it is not a claim of formal accessibility certification.

| Check | Observed result |
| --- | --- |
| Responsive geometry | All nine pages checked at 390px, 768px and 1440px iframe widths; none had horizontal overflow |
| Navigation | Desktop links, mobile disclosure, Escape/focus return and no-JavaScript navigation checked |
| Internal links | 207 local link/fragment references resolved |
| Referenced assets | 115 local HTML asset references resolved; every `<img>` has alternative text |
| Page structure | One H1, title, description and canonical per customer page; no duplicate IDs |
| Social metadata | Open Graph metadata present on all nine pages |
| CET price/configuration | 72 × 30 × 30 in., solid 304, quantity 2 displayed SKU `CET-ST-SST-72Wx30Dx30H`, $1,410 per table and $2,820 total, matching the unchanged catalog |
| CET quote-only states | Perforated top showed request-a-quote pricing; quantity above five used the quote path |
| CET handoff | Product, SKU, dimensions, material, top style and quantity appeared in the quote URL and selected configuration |
| CSC handoff | 18 × 12 × 12 in. chamber with shelf generated the corresponding SKU and prefilled the quote form |
| Form validation | Empty RFQ submission was prevented by native required-field validation; no sales message was sent |
| Form contracts | Existing action, method, field names, required/readonly flags and field constraints preserved on Contact and RFQ |
| Source integrity | `git diff --check`, `node --check script.js` and shared-shell check passed |
| Final independent review | 11 HTML files and 323 local references checked, including CSS image references; no missing targets or duplicate script loads. Corrected primary button hover text and confirmed white text in the browser. |
| Sensitive regression boundary | Pricing catalog, freight code, CET/CSC configuration scripts, 3D scripts, Stripe Worker and CNAME unchanged |

Computed contrast for the specified palette: white on Eden green approximately 5.30:1; white on forest approximately 11.98:1; muted text on white approximately 6.53:1. Decorative sage is not used for small body text on white. Essential control boundaries use a darker border than decorative separators. Dark CTA/footer focus indicators have a light outline.

## Practical limits and remaining phases

The preview browser has WebGL disabled. Configuration controls and quote handoffs were tested independently, but rotation and rendering of the existing 3D viewers require a WebGL-capable browser. No changes were made to those viewer scripts or model assets.

The existing configuration-summary control and form delivery integration are retained. A real inbox delivery test, print/save-to-PDF check on a target device, and a WebGL visual check belong in the production release smoke test. Do not send dummy sales requests or collect real payments as part of theme verification.

The repository currently keeps production checkout disabled. This implementation preserves that state and does not enable payment collection. Existing product catalog dimensions/materials are carried forward, not newly approved for sale by this visual update.

Phase 2 remains the detailed CET product experience and approved product/documentation matrix. Phase 3 remains the checkout-style quote basket and durable RFQ flow. This phase does not present nonfunctional quote-cart controls or nonexistent downloads.

## Release smoke test

After the change is approved and deployed, verify the production domain and direct page refreshes, mobile navigation, CET and CSC viewers on a supported browser, configuration summary printing, and quote receipt using an explicitly authorized test. Retain the existing `/products/cec/` compatibility redirect and production domain configuration.
