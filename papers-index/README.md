# CBSE Sample / Previous-Year Papers Index — The Success Squad

**Total: 10,605 unique entries** (verified count, 2026-12-13). Target was 10,000+;
the number above is the real count after deduplication and relevance cleaning —
nothing was padded, generated, or guessed.

Link-out index only: every entry is metadata + the source URL + attribution.
No PDFs or paper content are downloaded or hosted here.

## Files

- `papers.json` — array of `{title, class, subject, year, type, language, source, url}`
  (`null` where class/subject/year/language could not be read reliably from the URL/title).
- `papers.csv` — same data.
- `index_papers.py` — main indexer (official CBSE + sitemap sources), re-runnable.
- `add_sources.py` — second-pass source additions + re-cleaning.
- `stats.json`, `verification.json`, `run2.log` — run statistics and verification sample.

## Breakdown

By source:

| Source | Entries |
|---|---:|
| StudiesToday | 6,300 |
| CBSE Academic (official sample papers + marking schemes) | 974 |
| LearnCBSE | 775 |
| Vedantu | 773 |
| KopyKitab | 521 |
| CBSE (official previous-year papers, cbse.gov.in) | 500 |
| Extramarks | 216 |
| myCBSEguide | 154 |
| Jagran Josh | 115 |
| CBSETuts | 108 |
| Adda247 | 67 |
| Oliveboard | 45 |
| Hindustan Times Education | 30 |
| CBSEAcademic.in (independent site, links to official PDFs) | 13 |
| SchoolMyKids | 9 |
| Physics Wallah | 3 |
| BYJU'S Maths/Physics | 1 |
| FreshersLive | 1 |

By class: Class 10: 5,642 · 9: 1,447 · 8: 625 · 7: 557 · 6: 628 · 5: 435 ·
4: 316 · 3: 249 · 2: 156 · 1: 116 · class not stated in URL: 434.

By type: sample paper 7,911 · previous year paper 1,257 · practice paper 877 ·
marking scheme 440 · model paper 120. Worksheets were excluded.

## Method

1. **Official CBSE first.** Every Class X sample-paper/marking-scheme PDF link was
   extracted from the session index pages on cbseacademic.nic.in
   (2026-27, 2025-26, 2024-25, 2023-24, 2022-23, 2021-22, 2020-21; the 2019-20
   page could not be fetched). Previous-year board papers were extracted from
   cbse.gov.in/cbsenew/question-paper.html, Class X (`/X/`) files only,
   years 2022–2026 including compartment/second-exam sets. Sanskrit excluded
   throughout (0 Sanskrit URLs in the final index).
2. **Public sitemaps.** robots.txt was checked for sitemap locations, then
   sitemap indexes were followed recursively (priority to sub-sitemaps whose
   names mention cbse/sample/question/paper/class/school/board) for ~40
   candidate education sites. URLs were kept only if they matched
   sample-paper / question-paper / previous-year / model-paper / practice-paper /
   marking-scheme patterns **and** a CBSE/Class 1–10 context.
3. **Cleaning.** Removed: Class 11/12, ICSE/ISC, state boards (Bihar, UP, Goa,
   JK, …), NIOS, UGC-NET, CTET, NTSE, JEE/NEET/UPSC/SSC/banking/RBI and other
   competitive-exam papers, entrance-exam papers (Sainik, Navodaya, EAMCET),
   tag/category/hub index pages that are not papers, and book-category pages.
   Deduplicated by exact URL (0 duplicates after trailing-slash normalisation).
4. **Verification.** A random sample of 5 URLs per source (85 total) was checked
   with ranged GET requests: 79 returned HTTP 200/206. Failures: CollegeDunia
   returned 403 (bot block) for all 5 sampled URLs, so **all 1,821 CollegeDunia
   entries were dropped** rather than kept unverified; one official CBSE PDF
   returned 404 and was removed; Prepp was dropped earlier (403 + mostly
   UGC-NET/RBI content). See `verification.json`.

Sources that yielded nothing usable (sitemap unreachable, blocked, or no
relevant URLs): Shiksha (403), Toppr, Doubtnut, Embibe, Aglasem (both domains),
Cuemath, CBSE Guide, Entrance India, CBSE Online, Careers360, BYJU'S main,
Unacademy, Teachmint, K12 Academics, Gradeup, SaralStudy (all its matches were
other-board/ICSE), Testbook (3.1M sitemap URLs scanned; relevant CBSE school
papers were not in the prioritised sub-sitemaps fetched), NDTV, Amar Ujala,
India Today, NCERT Books Guru, CBSE Patra, GetMyUni.

## Limitations — read before using

- **Official CBSE sample papers exist only for Class 10** (and 12, out of
  scope). Classes 1–9 entries are third-party school/sample papers from
  education sites, not official CBSE publications. Label them as such in the UI.
- Classification (class/subject/year/type) is parsed from the URL slug, so a
  small share will be mislabelled; 434 entries have no class in the URL,
  1,326 no subject, and about half no year. These are `null`, never guessed.
- Some third-party "papers" are landing pages that contain the paper plus
  solutions/ads, not direct PDFs. Official CBSE entries are direct PDF/ZIP links.
- Link rot happens: re-run the indexer periodically and re-verify samples.
- Respect each source's terms: link out with attribution; do not copy or
  re-host their PDFs/content.

## Refresh

```bash
cd ~/workspace/success-squad/papers-index
python3 index_papers.py     # full rebuild (~6-8 min; writes papers.json/csv, stats.json)
python3 add_sources.py      # optional second-pass sources + re-clean
```

Note: a fresh full run may return slightly different counts (sitemaps change,
some sites rate-limit), and the CollegeDunia/Prepp exclusions above were applied
after verification — re-check any source whose sample fails before shipping.
