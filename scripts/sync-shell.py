#!/usr/bin/env python3
"""Sync shared header/footer and CSS links into committed static HTML.

Run from anywhere with: python scripts/sync-shell.py
Use --check to verify generated markup without modifying files. No site build
service or runtime templating is required: GitHub Pages serves the output HTML.
"""

import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = {
    "index.html": "home",
    "products/index.html": "products",
    "tables/index.html": "tables",
    "products/csc/index.html": "chambers",
    "resources/index.html": "resources",
    "about/index.html": "about",
    "contact/index.html": "contact",
    "request-a-quote/index.html": "quote",
    "404.html": "not-found",
}
LEGACY_PAGES = {
    "tables/index.html", "products/csc/index.html",
    "contact/index.html", "request-a-quote/index.html",
}
SHARED_STYLES = ("tokens", "base", "components")
SHARED_STYLE_PATTERN = re.compile(
    r'<link\b[^>]*href=[\"\']/assets/css/(?:tokens|base|components|legacy-theme)\.css[\"\'][^>]*>\s*',
    re.I,
)


def sync_head(head: str, legacy: bool) -> str:
    head = re.sub(
        r'\s*<!-- EIS shared styles:start -->.*?<!-- EIS shared styles:end -->\s*',
        "\n", head, flags=re.S,
    )
    head = SHARED_STYLE_PATTERN.sub("", head)
    head = re.sub(
        r'<script\b[^>]*src=[\"\']/script\.js[\"\'][^>]*>\s*</script>\s*',
        "", head, flags=re.I,
    )
    styles = SHARED_STYLES + (("legacy-theme",) if legacy else ())
    block = "<!-- EIS shared styles:start -->\n" + "\n".join(
        f'<link rel="stylesheet" href="/assets/css/{name}.css">' for name in styles
    ) + "\n<!-- EIS shared styles:end -->"
    if legacy:
        head = head.rstrip() + "\n" + block
    else:
        first_style = re.search(r'<link\b[^>]*\brel=[\"\']stylesheet[\"\'][^>]*>', head, re.I)
        if first_style:
            head = head[:first_style.start()].rstrip() + "\n" + block + "\n" + head[first_style.start():].lstrip()
        else:
            head = head.rstrip() + "\n" + block
    return head.rstrip() + '\n<script src="/script.js" defer></script>\n'


def sync_page(source: str, key: str, header: str, footer: str, legacy: bool) -> str:
    page_header = re.sub(
        r'\{\{current_([a-z]+)\}\}',
        lambda match: ' aria-current="page"' if match.group(1) == key else "",
        header,
    )
    source, count = re.subn(r'<header\b[^>]*>.*?</header>', lambda _: page_header, source, count=1, flags=re.S | re.I)
    if count != 1:
        raise ValueError("Expected one existing site header")
    footer_matches = list(re.finditer(r'<footer\b[^>]*>.*?</footer>', source, re.S | re.I))
    if not footer_matches:
        raise ValueError("Expected an existing site footer")
    match = footer_matches[-1]
    source = source[:match.start()] + footer + source[match.end():]

    def body_class(match):
        tag = match.group(0)
        existing = re.search(r'\bclass=([\"\'])(.*?)\1', tag)
        if existing:
            classes = existing.group(2).split()
            if "eis-foundation" not in classes:
                classes.append("eis-foundation")
            return tag[:existing.start()] + 'class="' + " ".join(classes) + '"' + tag[existing.end():]
        return tag[:-1] + ' class="eis-foundation">'

    source = re.sub(r'<body\b[^>]*>', body_class, source, count=1, flags=re.I)
    return re.sub(
        r'(<head\b[^>]*>)(.*?)(</head>)',
        lambda match: match.group(1) + sync_head(match.group(2), legacy) + match.group(3),
        source, count=1, flags=re.S | re.I,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Report out-of-sync pages without writing")
    args = parser.parse_args()
    header = (ROOT / "partials/header.html").read_text().strip()
    footer = (ROOT / "partials/footer.html").read_text().strip()
    changed = []
    checked = 0
    for path, key in PAGES.items():
        file = ROOT / path
        if not file.exists():
            raise SystemExit(f"Missing public page: {path}")
        checked += 1
        source = file.read_text()
        updated = sync_page(source, key, header, footer, path in LEGACY_PAGES)
        if source != updated:
            changed.append(path)
            if not args.check:
                file.write_text(updated)
    if changed:
        print(("Out of sync: " if args.check else "Updated: ") + ", ".join(changed))
        if args.check:
            raise SystemExit(1)
    else:
        print(f"Shared shell is current on {checked} pages.")


if __name__ == "__main__":
    main()
