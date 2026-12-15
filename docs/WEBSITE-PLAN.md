# Eden Industrial Systems — current website implementation plan

## Approved direction — December 14, 2026

The user approved a CET-focused website plan, fleshed out Phase 1, requested the return to green, and instructed implementation. This direction supersedes the August CSC-first hierarchy and four-page navigation examples elsewhere in the historical project documents. Existing product-claim, approved-asset, privacy, form-honesty and deployment safeguards still apply.

- **Primary:** Clean Environment Tables (CET), with solid-top tables as the starting point.
- **Secondary:** Clean Staging Chambers (CSC), with prototype/application review context.
- **Brand:** forest green, Eden green, white and charcoal; restrained sage surfaces.
- **Primary next step:** Configure a Table → review specifications/configuration → Request a Quote.
- **Custom/perforated:** a clear quotation path, without unverified availability or price promises.
- **Architecture:** existing static HTML/CSS/JavaScript and GitHub Pages domain. No framework or hosting migration.

The full strategy is recorded in the approved `EIS_Website_Plan_RevA` document. This file is the repository's implementation tracker. See [Phase 1 implementation notes](PHASE1-IMPLEMENTATION.md) for the delivered scope and verification.

## Phase 1 — foundation

### Shared design

| Role | Value | Use |
| --- | --- | --- |
| Forest | `#183D32` | Headings, footer and dark CTA |
| Eden green | `#347855` | Primary actions, links and active state |
| Green hover | `#265C40` | Hover/pressed actions |
| Sage | `#8FAF9B` | Decorative accents; not small text on white |
| Pale sage | `#EAF2ED` | Subtle section backgrounds |
| Off-white | `#F5F7F6` | Alternating surfaces |
| White | `#FFFFFF` | Main content and cards |
| Charcoal | `#202A26` | Body text |
| Muted text | `#52615A` | Supporting copy |
| Light border | `#D8E1DB` | Separators; essential controls use a stronger boundary |

Use a system sans-serif stack, readable 16px body text, approximately 56px desktop/36px mobile hero type, 44px or larger primary controls, generous section spacing, and restrained corners. Core content and navigation must remain usable without JavaScript. Preserve approved logo and product images.

### Header and footer

Desktop: logo, Tables, Chambers, Resources, About, Contact, Configure a Table. Mobile: accessible disclosure navigation with matching CSS/JavaScript breakpoint, visible focus, Escape closing, link selection closing and sensible focus restoration.

| Item | Destination |
| --- | --- |
| Logo | `/` |
| Tables | `/tables/` |
| Chambers | `/products/csc/` |
| Resources | `/resources/` |
| About | `/about/` |
| Contact | `/contact/` |
| Configure a Table | `/tables/#configure-title` |

Retain `/products/` as the product overview and `/request-a-quote/` as the inquiry flow. Preserve the old `/products/cec/` compatibility redirect. Internal docs, order admin and developer scripts are not customer navigation destinations. Only add footer policy/download links when real approved destinations exist.

### Homepage

1. CET-led hero: **Stainless worktables for controlled manufacturing.**
2. Four supported facts: stainless construction, configurable dimensions, product information, direct technical support.
3. Solid and perforated work-surface choices, plus custom table quote path.
4. Construction section using approved CAD imagery and supported frame/leg details.
5. Configure → review → request a quote.
6. Medical device manufacturing, laboratory/inspection and controlled manufacturing applications.
7. Resources: existing specifications, configuration summary tool and technical questions.
8. Smaller CSC section retaining application and prototype qualification.
9. Final Configure a Table / Request a Custom Quote action area.

Show honest CAD/illustrative captions. Do not introduce customer logos, certifications, load ratings, lead times, warranties, product thickness or finish claims without current evidence.

### Supporting work

- Align `/products/` with CET priority and a secondary CSC section.
- Add useful Resources and About pages so the navigation has real destinations.
- Add an accessible 404 recovery page.
- Use common shell, typography, buttons and green theme on existing CET, CSC, Contact and RFQ pages.
- Correct the sitemap to include all actual customer routes, including Tables.
- Preserve canonical production URLs, unique page metadata and existing form handling.
- Keep pricing catalog, checkout safeguards, Worker, freight rules and order administration behavior unchanged.

### Acceptance

Verify desktop, tablet and mobile layouts; navigation with mouse and keyboard; reduced motion; usable content without JavaScript; all internal destinations and fragment links; imagery and metadata; no new runtime errors; CET solid/perforated/quantity behavior; CET and CSC quote prefilling; configuration summary; and unchanged form destination/required fields. Test form behavior without sending real sales messages.

## Phase 2 — CET product experience

Resolve the released product matrix and current product facts before changing offerings. Refine specification content, documentation, product photography, configuration states, pricing labels and the mobile buying flow. Do not silently replace customer selections when eligibility changes.

Open product decisions include current sheet thickness and finish, released dimensions/materials, validated loading information, packaging and shipment assumptions, and current documentation. The existing catalog is preserved by Phase 1, not newly certified for sale by a visual refresh.

## Phase 3 — quote system

Build the agreed checkout-style quote basket only after the foundation and product inputs are ready. Include persistent multiple line items, explicit edit/save, contact/delivery fields, a durable RFQ reference, accurate receipt and one operational sales queue. Do not display Add to Quote or a quote basket count until that functionality exists.

## Phase 4 — supporting content

Expand useful released product documents and application content. Current Resources is a navigation/support page, not a claim that every planned PDF is released. Publish assembly, care, shipping, warranty and other customer documents when the actual approved files and policies are ready.

## Phase 5 — release and commerce

Validate deployment, real receiving workflows, performance and product readiness. Enable online purchases only for confirmed eligible configurations with reliable server-side totals, freight/tax handling and fulfillment information. Do not enable production payment collection as a side effect of the Phase 1 theme work.
