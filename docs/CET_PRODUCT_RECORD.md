# CET product record — Phase 2 (approved values)
Last edited: December 2026 · Current website product baseline

## Product identification
- Product family: Clean Environment Table (CET).
- Standard offer: solid top (ST), Type 304 stainless (SST), brushed #4 finish.
- SKU format: `CET-ST-SST-[W]Wx[D]Dx[H]H`, where dimensions are inches. Add `-1` for braked casters, `-2` for lower shelf, or `-1-2` for both. No suffix for included levelers without a shelf. Laminate tops use CET-LT-WHT (white) or CET-LT-BLK (black); ESD laminate adds -3 after other option suffixes (e.g. CET-LT-BLK-72Wx30Dx30H-1-3).
- Configurator starting configuration: **48 W × 24 D × 30 H** (`CET-ST-SST-48Wx24Dx30H`).
- Other reference configuration: **72 W × 30 D × 30 H** (`CET-ST-SST-72Wx30Dx30H`).

## Structure and construction
- Worksurface: 18-gauge Type 304 stainless steel, brushed #4 finish.
- Frame: 16-gauge Type 304 stainless steel, brushed finish; 2 × 2 in. tubing, with support bracing.
- Worksurface: fully welded seamless assembly, per current CAD drawings.
- Legs: four removable stainless legs with concealed mounting hardware.
- Levelers: adjustable nylon-padded feet, ±1/2 in. per drawing.
- Standard assembly: position worksurface upside down on a clean protective blanket, install four leg subassemblies with supplied hardware, turn upright, level all feet.
- Tools for assembly: 9/16-in. deep socket and wrench. No published numerical torque.

## Drawing references
| Configuration | Drawing | Revision | Approximate weight |
| --- | --- | --- | --- |
| 48 W × 24 D × 30 H | 100482430 | A | 65 lb (SolidWorks CAD-calculated) |
| 72 W × 30 D × 30 H | 100723030 | A | Not populated on drawing |

Online reference naming: family 100 followed by two-digit width, depth and height in inches. The 72-inch source drawing previously referenced 000018; its public reference is 100723030 Rev A. The user supplied both public reference PDFs and the CET assembly instruction PDF on December 17, 2026. The public 72-inch PDF drawing number was corrected to 100723030 while retaining Rev A. The 48-inch PDF sheet count was corrected to Sheet 1 of 1. The drawings are available as individual PDFs at `/assets/downloads/cet/100482430-Rev-A.pdf` and `/assets/downloads/cet/100723030-Rev-A.pdf`. The assembly instructions are a separate PDF at `/assets/downloads/cet/CET-Assembly-Instructions.pdf`. The public PDFs have company metadata; visible content is unchanged except for the corrected drawing number and sheet count.

## Pricing and order policy
- `/tables/cet-prices.json` contains the approved ST-SST selling prices from the December 21, 2026 pricing model: 36 size/height combinations × 4 accessory configurations × 5 quantity tiers. The website looks up the full configured SKU and the quantity tier. Do not replace catalog figures with guessed values. Legacy non-ST-SST catalog entries are retained for compatibility only, not offered as public prices.
- Displayed equipment price includes worksurface, frame, legs, levelers, assembly hardware, and packaging supplies.
- Shipping and freight are **not** included. Taxes, final freight, and delivery commitments are confirmed with the formal quote.
- Published catalog quantities: 1 to 5. Quantities of 6 or more go to project quotation.
- Perforated top (PT): quotation and engineering review only.
- 316L (SSTL): quotation and engineering review only.
- All selectable dimensions follow the same made-to-order quote path. Catalog-priced solid 304 configurations use the existing prices regardless of drawing availability.
- Estimated lead time: ~7 days (Confirmed with quote). No stock or quick-ship claims.
- Optional lower shelf, braked casters instead of levelers, or both are priced by exact configured SKU and quantity for ST-SST tables, including 96-inch widths. No fixed caster surcharge or estimated shelf surcharge is used. The approved removable shelf is formed sheet metal without support tubing or cross braces; the published pricing includes the selected accessories. Laminate, ESD laminate, and other quote-only configurations remain unpriced. The 3D preview displays casters, white/black laminate and the lower shelf from the provided CAD references. The configured SKU carries the accessory suffix in the configurator, basket, PDF summary and direct quote. RFQ submission retains a compatible base SKU and generated accessory note, plus the configured SKU. Updated RFQ Worker code validates and stores the suffixed SKU; deploy that worker revision to enable suffixed admin RFQ and formal quote lines.
- Direct purchase and test checkout are intentionally not on the Phase 2 customer page; purchasing is handled via formal quotation.
- Before fabrication, Eden sends the customer an order-specific approval drawing showing the exact dimensions and configuration being purchased. Manufacturing begins only after the customer returns the signed approval drawing; the completed table is then shipped. The signed drawing, not the illustrative online preview, defines the ordered configuration.

## CAD preview assets
- Source GLBs received December 19: 000031 (72 × 30 × 30 solid stainless with casters), 000025 (72 × 30 nominal laminate top), and 000038 (72 × 30 × 30 solid stainless with lower shelf).
- The lightweight public component GLB at `/assets/models/cet-preview-components.glb` contains the caster mesh (part 000035, nominal 5-inch mounted height) and laminate slab (part 000027, 72 × 30 × 1.25 inches). The preview uses fixed-size caster geometry, scales only the slab width/depth, and adjusts leg length to maintain the configured finished height. The supplied laminate assembly measures about 31.2 inches tall; the public view normalizes overall height to the selected value and is illustrative, not a manufacturing drawing. Black is a recolored white reference; ESD variants use the same visual geometry without claiming validated ESD performance. The component GLB also contains shelf pan 000039 (64 × 26 × 2.098 inches at 72 × 30) and support tube 000040 (63.904 × 2 × 2 inches). The preview scales the pan horizontally and rail length only, fits the narrower laminate leg spacing, and maintains a nominal 12-inch shelf surface height above the finished floor for either height and foot option. This mounting-height convention and laminate adaptation are illustrative extrapolations from the supplied 30-inch-high stainless model. The shelf preview remains the earlier supplied CAD model. The public preview is illustrative; the signed order-specific approval drawing defines the actual shelf construction.
- Laminate/ESD SKU validation requires the updated RFQ Worker to be deployed before publishing the website change.

## Pending validation / unreleased claims
- Load capacity and deflection have not been validated for public claims.
- Shipping crate/pallet design, weights, and final freight charges need order-specific confirmation.
- The 72-inch assembly instructions use the same leg-attachment concept; a size-specific assembly guide can be published separately if required.
- Marketing imagery is representative CAD; never label it as a photo of a finished product.

## Publication guardrails
- Preserve 48×24×30 as the initial configurator selection.
- Treat the two drawings as examples only.
- If price data fails, keep quote available, show no stale price.
- Show 3D by default. If unavailable, display a clear message and retain functional configuration controls.
- Preserve CET and CSC quote request paths and native Formspree submission.
