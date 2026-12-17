#!/usr/bin/env python3
"""Second pass: add extra sources to papers.json, re-applying all exclusion rules."""
import json, re, csv, collections
import index_papers as ix

rows = json.load(open(ix.OUT / "papers.json"))
# drop anything the tightened rules now exclude
rows = [r for r in rows if not ix.EXCLUDE_RE.search(r["url"].lower())]
for r in rows:
    ix.entries[r["url"]] = r
print("after re-clean:", len(rows))

NEW = [s for s in ix.SOURCES if s[0] in (
    "Hindustan Times Education", "NDTV Education", "Amar Ujala", "FreshersLive",
    "NCERT Books Guru", "CBSE Patra")]
for name, eps in NEW:
    n0 = len(ix.entries)
    urls, fetched, remaining = ix.sitemap_urls(eps)
    kept = 0
    for u in urls:
        if ix.relevant(u):
            before = len(ix.entries); ix.add(u, name); kept += len(ix.entries) - before
    ix.stats[name + " (pass2)"] = {"sitemaps_fetched": fetched, "urls_seen": len(urls), "kept": kept}
    ix.save()
    print(f"{name}: sitemaps={fetched} urls={len(urls)} kept=+{kept} total={len(ix.entries)}", flush=True)

rows = ix.save()
print("TOTAL", len(rows))
print(collections.Counter(r["source"] for r in rows))
print(collections.Counter(r["class"] for r in rows))
print(collections.Counter(r["type"] for r in rows))
