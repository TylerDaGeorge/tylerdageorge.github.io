# Eden Industrial Systems website

Static HTML, CSS and JavaScript for [edenindustrialsystems.com](https://edenindustrialsystems.com/). The production domain is configured by `CNAME`; preserve it.

## Local preview

From the repository root:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/`. No build or package installation is required for hosting. The existing optional CET and CSC 3D previews load Three.js from esm.sh; the rest of the site and configuration/RFQ tools are independent of that viewer.

## Shared design

- `assets/css/tokens.css`: approved green palette and design tokens.
- `assets/css/base.css`: base typography, layout and accessibility.
- `assets/css/components.css`: shared navigation, footer, buttons and components.
- `assets/css/legacy-theme.css`: compatibility theme for existing product/form layouts.
- `assets/css/home.css`: homepage and product overview.
- `assets/css/support.css`: Resources, About and 404.
- `partials/header.html` and `partials/footer.html`: shared shell source.
- `scripts/sync-shell.py`: writes shared shell into the static pages. Run after editing the partials, and commit the generated HTML with those changes.

```sh
python3 scripts/sync-shell.py
```

Public content is delivered as HTML. There is no runtime fetch requirement for navigation/footer. Existing product page scripts and the Stripe Worker are separate from the Phase 1 design.

## Current plan

Read `docs/AGENTS.md`, `docs/WEBSITE-PLAN.md` and the related project documents before substantive changes. `docs/PHASE1-IMPLEMENTATION.md` records this phase and its verification. The approved December 2026 CET-first/green direction supersedes the old August positioning examples.

## Customer flows

- Tables/configuration: `/tables/`
- Staging chambers/configuration: `/products/csc/`
- Product overview: `/products/`
- Product resources: `/resources/`
- About: `/about/`
- Contact: `/contact/`
- Request a quote: `/request-a-quote/`

Contact/RFQ forms use the existing Formspree endpoint. Preserve field names and never simulate a successful submission. Use intercepted test requests for local verification, not real messages to the sales inbox.
