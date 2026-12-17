#!/usr/bin/env python3
"""Index real CBSE Classes 1-10 sample / previous-year papers from public sources.

Link-out metadata index only. Every URL is extracted from an official index page
or a public sitemap actually fetched at runtime. No URLs are generated.
"""
import csv, gzip, html, io, json, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import urljoin, unquote, urlparse

OUT = Path(__file__).parent
UA = "Mozilla/5.0 (compatible; SuccessSquadPaperIndexer/1.0; link-index only)"

def fetch(url, timeout=30):
    try:
        p = subprocess.run(["curl", "-sL", "--compressed", "--max-time", str(timeout),
                            "-A", UA, "-w", "\n%{http_code}", url],
                           capture_output=True, timeout=timeout + 10)
        raw = p.stdout
        body, _, code = raw.rpartition(b"\n")
        if code.strip() != b"200":
            return None
        if url.endswith(".gz"):
            try: body = gzip.decompress(body)
            except Exception: pass
        return body.decode("utf-8", "ignore")
    except Exception:
        return None

def head_ok(url):
    try:
        p = subprocess.run(["curl", "-sL", "-o", "/dev/null", "--max-time", "20",
                            "-A", UA, "-w", "%{http_code}", "-r", "0-0", url],
                           capture_output=True, timeout=30)
        return p.stdout.decode().strip() in ("200", "206")
    except Exception:
        return False

# ---------- classification ----------
SUBJECTS = [
    ("social science", "Social Science"), ("social-science", "Social Science"),
    ("mathematics", "Mathematics"), ("maths", "Mathematics"), ("math", "Mathematics"),
    ("science", "Science"), ("physics", "Physics"), ("chemistry", "Chemistry"),
    ("biology", "Biology"), ("english", "English"), ("hindi", "Hindi"),
    ("computer", "Computer Science"), ("information-technology", "Information Technology"),
    ("artificial-intelligence", "Artificial Intelligence"),
    ("home-science", "Home Science"), ("economics", "Economics"),
    ("accountancy", "Accountancy"), ("business", "Business Studies"),
    ("history", "History"), ("geography", "Geography"),
    ("political-science", "Political Science"), ("evs", "EVS"),
    ("environmental", "EVS"), ("gk", "General Knowledge"),
    ("general-knowledge", "General Knowledge"), ("urdu", "Urdu"),
    ("french", "French"), ("german", "German"), ("spanish", "Spanish"),
    ("bengali", "Bengali"), ("tamil", "Tamil"), ("telugu", "Telugu"),
    ("marathi", "Marathi"), ("gujarati", "Gujarati"), ("punjabi", "Punjabi"),
    ("malayalam", "Malayalam"), ("kannada", "Kannada"), ("odia", "Odia"),
    ("assamese", "Assamese"), ("painting", "Painting"), ("music", "Music"),
    ("physical-education", "Physical Education"), ("drawing", "Drawing"),
    ("art", "Art"), ("moral-science", "Moral Science"),
]
PAPER_RE = re.compile(r"(sample[-_ ]?paper|samplepaper|question[-_ ]?paper|previous[-_ ]year|"
                      r"model[-_ ]?paper|practice[-_ ]?paper|marking[-_ ]?scheme|board[-_ ]?paper|"
                      r"past[-_ ]?paper|mock[-_ ]?paper|guess[-_ ]?paper|sqp\b|sample[-_ ]?question)", re.I)
EXCLUDE_RE = re.compile(r"(class[-_ ]?(11|12)\b|class(11|12)\b|class[-_ ]?xii\b|class[-_ ]?xi\b|cbse[-_ ](11|12)\b|(11|12)th\b|"
                        r"ugc|net-exam|ctet|ntse|scholarship|recruitment|/jobs/|"
                        r"(bihar|up|mp|rajasthan|maharashtra|gujarat|punjab|haryana|karnataka|kerala|tamil[-_ ]nadu|west[-_ ]bengal|odisha|assam|jharkhand|chhattisgarh|uttarakhand|himachal|andhra|telangana)[-_ ]board|"
                        r"\bicse\b|\bisc\b|state[-_ ]board|\brbi\b|\bsbi\b|ibps|cuet|nios|eamcet|sainik|entrance|hssc|/books/|navodaya|"
                        r"(goa|jk|gseb|msbshse|bseb|upmsp|rbse|mpbse|pseb|hbse|wbbse|kseeb)[-_ ]board|"
                        r"\bjee\b|\bneet\b|\bupsc\b|\bssc\b|banking|railway|\bgate\b|olympiad|"
                        r"sanskrit|worksheet|ncert[-_ ]?solution|notes\b|mcq|quiz|"
                        r"admit[-_ ]?card|result\b|date[-_ ]?sheet|answer[-_ ]?key[-_ ]?only)", re.I)
CLASS_RE = re.compile(r"class[-_ ]?(10|[1-9])\b|class(10|[1-9])\b|std[-_ ]?(10|[1-9])\b|"
                      r"grade[-_ ]?(10|[1-9])\b|class[-_ ]?x\b(?!i)", re.I)
YEAR_RE = re.compile(r"\b(20[12][0-9])\b")

def classify(url, title=""):
    text = (unquote(url) + " " + title).lower()
    cls = None
    m = CLASS_RE.search(text)
    if m:
        g = next((x for x in m.groups() if x), None)
        cls = int(g) if g else 10
    subject = next((name for key, name in SUBJECTS if key in text), None)
    ym = YEAR_RE.search(text)
    year = int(ym.group(1)) if ym and 2010 <= int(ym.group(1)) <= 2027 else None
    if "marking" in text and "scheme" in text: typ = "marking scheme"
    elif "previous" in text or "past-paper" in text or "board-paper" in text: typ = "previous year paper"
    elif "practice" in text or "mock" in text or "guess" in text: typ = "practice paper"
    elif "model" in text: typ = "model paper"
    else: typ = "sample paper"
    lang = "Hindi" if ("hindi-medium" in text or "-hindi-" in text or "hindi_medium" in text) else None
    return cls, subject, year, typ, lang

def humanize(url):
    slug = urlparse(url).path.rstrip("/").split("/")[-1]
    slug = re.sub(r"\.(html?|pdf|zip|aspx?)$", "", slug, flags=re.I)
    slug = unquote(slug).replace("-", " ").replace("_", " ").strip()
    return slug[:160].title() if slug else url

def relevant(url):
    u = unquote(url).lower()
    if not PAPER_RE.search(u): return False
    if EXCLUDE_RE.search(u): return False
    if "/tag/" in u or "/category/" in u: return False
    if re.search(r"cbse-sample-papers-for-class-\d+-[a-z-]+/?$", u): return False  # hub page, not a paper
    # must look like school/CBSE context
    if not re.search(r"(cbse|class[-_ ]?(10|[1-9])\b|class(10|[1-9])\b|std[-_ ]|grade[-_ ]|board)", u):
        return False
    return True

entries = {}   # url -> entry
stats = {}

def add(url, source, title=None, cls=None, subject=None, year=None, typ=None, lang=None):
    url = url.strip()
    if not url.startswith("http") or url in entries: return
    c, s, y, t, l = classify(url, title or "")
    entries[url] = {
        "title": title or humanize(url),
        "class": cls if cls is not None else c,
        "subject": subject or s,
        "year": year if year is not None else y,
        "type": typ or t,
        "language": lang or l,
        "source": source,
        "url": url,
    }

# ---------- official CBSE ----------
def official():
    src = "CBSE Academic (official)"
    sessions = ["2026-27", "2025-26", "2024-25", "2023-24", "2022-23", "2021-22", "2020-21", "2019-20"]
    pages = 0
    for sess in sessions:
        page = f"https://cbseacademic.nic.in/SQP_CLASSX_{sess}.html"
        body = fetch(page)
        if not body:
            print(f"  official SQP {sess}: page not fetched", flush=True); continue
        pages += 1
        n0 = len(entries)
        for href, text in re.findall(r'href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', body, re.S | re.I):
            full = urljoin(page, html.unescape(href))
            if not re.search(r"\.(pdf|zip)$", full, re.I): continue
            if "sanskrit" in full.lower(): continue
            t = re.sub(r"<[^>]+>", " ", text); t = html.unescape(re.sub(r"\s+", " ", t)).strip()
            typ = "marking scheme" if re.search(r"(_MS|MS\.pdf|marking)", full, re.I) else "sample paper"
            subj = next((name for key, name in SUBJECTS if key in full.lower()), None)
            add(full, src, title=f"CBSE Class 10 {subj or t or 'Sample Paper'} {sess} ({'Marking Scheme' if typ=='marking scheme' else 'Sample Paper'})",
                cls=10, subject=subj, year=int(sess[:4]) + 1, typ=typ)
        print(f"  official SQP {sess}: +{len(entries)-n0}", flush=True)
    stats[src] = {"pages_fetched": pages}

    src2 = "CBSE (official previous-year papers)"
    page = "https://www.cbse.gov.in/cbsenew/question-paper.html"
    body = fetch(page, 60)
    if body:
        n0 = len(entries)
        for href in re.findall(r'href=["\']([^"\']+\.(?:pdf|zip))["\']', body, re.I):
            full = urljoin(page, html.unescape(href))
            if "/X/" not in full:  # Class X only; XII is out of scope
                continue
            if "sanskrit" in full.lower(): continue
            ym = YEAR_RE.search(full)
            year = int(ym.group(1)) if ym else None
            subj = next((name for key, name in SUBJECTS if key in full.lower()), None)
            fname = unquote(full.rstrip("/").split("/")[-1]).rsplit(".", 1)[0].replace("_", " ")
            add(full, src2, title=f"CBSE Class 10 {subj or fname} {year or ''} Previous Year Paper".strip(),
                cls=10, subject=subj, year=year, typ="previous year paper")
        print(f"  cbse.gov.in previous-year: +{len(entries)-n0}", flush=True)
        stats[src2] = {"pages_fetched": 1}
    else:
        print("  cbse.gov.in question-paper page not fetched", flush=True)
        stats[src2] = {"pages_fetched": 0}

# ---------- sitemap sources ----------
SOURCES = [
    ("Vedantu", ["https://www.vedantu.com/sitemap.xml"]),
    ("Jagran Josh", ["https://www.jagranjosh.com/sitemap.xml"]),
    ("Careers360", ["https://www.careers360.com/sitemap.xml"]),
    ("BYJU'S", ["https://byjus.com/sitemap.xml"]),
    ("StudiesToday", ["https://www.studiestoday.com/sitemap.xml"]),
    ("SaralStudy", ["https://www.saralstudy.com/sitemap.xml"]),
    ("LearnCBSE", ["https://www.learncbse.in/sitemap_index.xml", "https://www.learncbse.in/sitemap.xml"]),
    ("myCBSEguide", ["https://www.mycbseguide.com/sitemap.xml"]),
    ("Testbook", ["https://testbook.com/sitemap.xml", "https://www.testbook.com/sitemap.xml"]),
    ("Shiksha", ["https://www.shiksha.com/sitemap.xml"]),
    ("Toppr", ["https://www.toppr.com/sitemap.xml"]),
    ("Extramarks", ["https://www.extramarks.com/sitemap.xml"]),
    ("Aglasem Schools", ["https://schools.aglasem.com/sitemap.xml", "https://schools.aglasem.com/sitemap_index.xml"]),
    ("CBSETuts", ["https://www.cbsetuts.com/sitemap_index.xml", "https://www.cbsetuts.com/sitemap.xml"]),
    ("Doubtnut", ["https://www.doubtnut.com/sitemap.xml"]),
    ("Embibe", ["https://www.embibe.com/sitemap.xml"]),
    ("Prepp", ["https://prepp.in/sitemap.xml"]),
    ("Unacademy", ["https://unacademy.com/sitemap.xml"]),
    ("Cuemath", ["https://www.cuemath.com/sitemap.xml"]),
    ("Adda247", ["https://www.adda247.com/sitemap.xml"]),
    ("Teachmint", ["https://www.teachmint.com/sitemap.xml"]),
    ("CBSE Online", ["https://cbse.online/sitemap.xml", "https://www.cbse.online/sitemap.xml"]),
    ("Physics Wallah", ["https://www.pw.live/sitemap.xml"]),
    ("Gradeup / BYJU'S Exam Prep", ["https://byjusexamprep.com/sitemap.xml"]),
    ("Oliveboard", ["https://www.oliveboard.in/sitemap.xml"]),
    ("K12 Academics", ["https://www.k12academics.com/sitemap.xml"]),
    ("CBSE Guide", ["https://www.cbseguide.com/sitemap.xml"]),
    ("Entrance India", ["https://www.entranceindia.com/sitemap.xml"]),
    ("SchoolMyKids", ["https://www.schoolmykids.com/sitemap.xml"]),
    ("Edurev", ["https://edurev.in/sitemap.xml"]),
    ("CBSEAcademic.in (independent)", ["https://cbseacademic.in/sitemap_index.xml"]),
    ("Aglasem", ["https://aglasem.com/sitemap.xml"]),
    ("KopyKitab", ["https://www.kopykitab.com/sitemap.xml", "https://www.kopykitab.com/blog/sitemap.xml"]),
    ("GetMyUni", ["https://www.getmyuni.com/sitemap"]),
    ("CollegeDunia", ["https://collegedunia.com/sitemap.xml"]),
    ("BYJU'S Maths/Physics", ["https://byjus.com/sitemaps/maths-sitemap.xml", "https://byjus.com/sitemaps/physics-sitemap.xml", "https://byjus.com/sitemaps/news-sitemap.xml"]),
    ("Careers360 School", ["https://school.careers360.com/sitemap.xml"]),
    ("India Today Education", ["https://www.indiatoday.in/sitemap.xml"]),
    ("Hindustan Times Education", ["https://www.hindustantimes.com/sitemap.xml"]),
    ("NDTV Education", ["https://www.ndtv.com/sitemap.xml"]),
    ("Amar Ujala", ["https://www.amarujala.com/sitemap.xml"]),
    ("FreshersLive", ["https://www.fresherslive.com/sitemap.xml"]),
    ("NCERT Books Guru", ["https://ncertbooks.guru/sitemap_index.xml", "https://ncertbooks.guru/sitemap.xml"]),
    ("CBSE Patra", ["https://cbsepatra.com/sitemap_index.xml", "https://cbsepatra.com/sitemap.xml"]),
]

PRIORITY = re.compile(r"(cbse|sample|question|paper|class|school|board)", re.I)

def sitemap_urls(entry_points, max_sub=500):
    seen, queue, page_urls = set(), list(entry_points), []
    fetched = 0
    while queue and fetched < max_sub and len(page_urls) < 500000:
        batch, queue = queue[:40], queue[40:]
        batch = [u for u in batch if u not in seen]
        for u in batch: seen.add(u)
        with ThreadPoolExecutor(max_workers=8) as ex:
            results = list(ex.map(lambda u: (u, fetch(u, 35)), batch))
        for u, body in results:
            if not body: continue
            fetched += 1
            locs = [html.unescape(x.strip()) for x in re.findall(r"<loc>(.*?)</loc>", body, re.S)]
            if "<sitemapindex" in body:
                subs = [l for l in locs if l not in seen]
                subs.sort(key=lambda l: 0 if PRIORITY.search(l) else 1)
                queue.extend(subs)
            else:
                page_urls.extend(locs)
        # keep queue prioritised
        queue.sort(key=lambda l: 0 if PRIORITY.search(l) else 1)
    return page_urls, fetched, len(queue)

def run():
    print("== Official CBSE ==", flush=True)
    official()
    for name, eps in SOURCES:
        t0 = time.time(); n0 = len(entries)
        try:
            urls, fetched, remaining = sitemap_urls(eps)
        except Exception as e:
            print(f"{name}: ERROR {e}", flush=True); stats[name] = {"error": str(e)}; continue
        kept = 0
        for u in urls:
            if relevant(u):
                before = len(entries); add(u, name); kept += len(entries) - before
        stats[name] = {"sitemaps_fetched": fetched, "sitemaps_unfetched": remaining,
                       "urls_seen": len(urls), "kept": kept}
        print(f"{name}: sitemaps={fetched} urls={len(urls)} kept=+{kept} total={len(entries)} ({time.time()-t0:.0f}s)", flush=True)
        save()  # checkpoint

def save():
    rows = sorted(entries.values(), key=lambda r: (r["class"] or 99, r["source"], r["title"]))
    (OUT / "papers.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    with open(OUT / "papers.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["title", "class", "subject", "year", "type", "language", "source", "url"])
        w.writeheader(); w.writerows(rows)
    (OUT / "stats.json").write_text(json.dumps(stats, indent=1))
    return rows

if __name__ == "__main__":
    run()
    rows = save()
    print(f"\nTOTAL unique entries: {len(rows)}")
    from collections import Counter
    print("by source:", Counter(r["source"] for r in rows))
    print("by class:", Counter(r["class"] for r in rows))
    print("by type:", Counter(r["type"] for r in rows))
