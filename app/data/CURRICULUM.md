# Curriculum - sources, counts and gaps

Generated 2026-12-14 by `app/scripts/index-curriculum.py` for session 2026-27, English medium.

**Hindi and Sanskrit are excluded per user instruction (English only), even though CBSE normally includes Hindi and often Sanskrit / a third language.**

## Counts

| Class | Subjects | Chapters/units | Per subject |
|---|---|---|---|
| 1 | 4 | 22 | English 9, Mathematics 13, Art 0, Physical Education 0 |
| 2 | 4 | 24 | English 13, Mathematics 11, Art 0, Physical Education 0 |
| 3 | 6 | 79 | English 12, Mathematics 14, EVS 12, Computational Thinking and Artificial Intelligence 14, Art 20, Physical Education 7 |
| 4 | 6 | 71 | English 12, Mathematics 14, EVS 10, Computational Thinking and Artificial Intelligence 14, Art 18, Physical Education 3 |
| 5 | 6 | 72 | English 10, Mathematics 15, EVS 10, Computational Thinking and Artificial Intelligence 15, Art 19, Physical Education 3 |
| 6 | 8 | 88 | English 5, Mathematics 10, Science 12, Social Science 14, Computational Thinking and Artificial Intelligence 14, Vocational Education 6, Art 22, Physical Education 5 |
| 7 | 8 | 97 | English 5, Mathematics 15, Science 12, Social Science 20, Computational Thinking and Artificial Intelligence 12, Vocational Education 7, Art 20, Physical Education 6 |
| 8 | 8 | 90 | English 5, Mathematics 14, Science 13, Social Science 15, Computational Thinking and Artificial Intelligence 11, Vocational Education 7, Art 19, Physical Education 6 |
| 9 | 8 | 95 | English 8, Mathematics 14, Science 13, Social Science 15, Information Technology 10, Skill Education 12, Art 17, Physical Education 6 |
| 10 | 7 | 93 | English 18, Mathematics 14, Science 13, Social Science 22, Information Technology 9, Art 4, Physical Education 13 |
| **Total** | **65 subject slots** | **731** | |

## How subjects were decided

- Classes 1-2: NCERT English-medium catalogue lists only English (Mridang) and Mathematics (Joyful-Mathematics) once Hindi is excluded. There is no NCERT EVS book before Class 3 (The World Around Us starts in Class 3) and CBSE Computational Thinking & AI starts in Class 3, so EVS and Computer are dropped for Classes 1-2. Art and Physical Education are kept as foundational curricular areas with honestly empty chapter lists (no NCERT textbook exists).
- Classes 3-5: English (Santoor), Mathematics (Maths/Math Mela), EVS (officially The World Around Us), Arts (Bansuri), Physical Education and Well Being (Khel Yoga), plus CBSE Computational Thinking and Artificial Intelligence (integrated into Mathematics/The World Around Us; no separate AI part).
- Classes 6-8: English (Poorvi), Mathematics (Ganita Prakash), Science (Curiosity), Social Science (Exploring Society India and Beyond), Arts (Kriti), Physical Education and Well Being (Khel Yatra), Vocational Education (Kaushal Bodh), plus CBSE CT & AI (40 h CT + 20 h AI + 40 h projects).
- Class 9: English (Kaveri), Mathematics (Ganita Manjari I-II), Science (Exploration), Social Science (Understanding Society India and Beyond I-II), Arts (Madhurima), Physical Education and Well Being (Khel Praveen), Skill Education (Kaushal Vikas), plus optional Information Technology (402).
- Class 10: English (First Flight + Footprints without Feet; Words and Expressions 2 is a workbook, noted not chaptered), Mathematics, Science, Social Science (four NCERT books), Health and Physical Education, Art Education (internal assessment, no NCERT textbook; CBSE art-form areas listed, labelled as areas), plus optional Information Technology (402).
- CBSE does not offer 'Computer Science' under that name in Classes 9-10: Computer Applications (165), Information Technology (402) and Artificial Intelligence (417) are the alternatives; IT 402 is used here.

## Sources

- NCERT textbook catalogue (subjects, books, codes, chapter-file ranges): http://ncert.nic.in/textbook.php - plain HTTP because HTTPS to ncert.nic.in is dropped by this VM's egress proxy. The catalogue prints no chapter titles, only 'Chapter N' links; range 0-N means prelims + chapter files 1..N, and every book's title count here is validated to equal N.
- Chapter titles: contents listings fetched from https://ncerthelp.com/ncert-books/class-<1-9>/, cross-checked against NCERTTextbooks / LearnCBSE / NCERT Archive contents pages where the listing was OCR-garbled, truncated, in the wrong medium or missing a book (each override in the script cites its source URL; per-book `contentsSourceUrl` is in curriculum.json). Third-party listings are labelled as such, not presented as NCERT pages.
- CBSE CT & AI curriculum + student handbooks Classes 3-8: https://cbseacademic.nic.in/web_material/CurriculumMain27/CTAI_Pri<3-8>SH_2026-27.pdf (via https://cbseacademic.nic.in/ct-ai.html).
- CBSE Information Technology 402 curricula: https://cbseacademic.nic.in/web_material/Curriculum27/sec/402-IT-IX.pdf and https://cbseacademic.nic.in/web_material/Curriculum27/Sec/402-IT-X.pdf. Note: the Class 10 PDF is internally inconsistent (scheme table/detailed unit: 'Maintain Healthy, Safe and Secure Working Environment'; one summary list: 'Web Applications and Security') and Part A Unit 3 is 'ICT Skills-II' in the scheme table but '...Skills-I' in the detailed list - scheme wording is used, expanded in full.
- CBSE Kaushal Bodh frameworks: https://cbseacademic.nic.in/web_material/Curriculum27/Kaushal_Bodh_<6|7|8>.pdf.
- CBSE Art Education: https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart1/Art_Education_SecP1IX_2026-27.pdf.

## Spot-checks against NCERT prelims (contents) PDFs

Downloaded and read on 2026-12-14; contents pages match the titles/counts in curriculum.json exactly:
- Class 6 Mathematics, Ganita Prakash (10 chapters): http://ncert.nic.in/textbook/pdf/fegp1ps.pdf
- Class 9 English, Kaveri (8 chapters + paired poems): http://ncert.nic.in/textbook/pdf/iebe1ps.pdf
- Class 10 Mathematics (14 chapters): http://ncert.nic.in/textbook/pdf/jemh1ps.pdf

NCERT PDF downloads are heavily throttled from this VM, so not every prelims PDF could be downloaded; remaining books are count-validated against the NCERT catalogue and title-cross-checked across contents listings. Do not claim every title was verified from an NCERT PDF.

## Conventions and gaps

- `n` is the printed chapter number where verified (Class 9 Part-II books continue 9-14 / 10-15); otherwise it is the sequence within the book. Per-chapter `pdfUrl` follows the NCERT file pattern <code><NN>.pdf; individual file availability was not HEAD-verified for every chapter.
- Unit-based books (Poorvi Classes 6-8, Khel Yoga/Yatra/Praveen) list NCERT units as chapters with main texts / printed chapters as topics, matching the NCERT file count.
- Art/PE Classes 1-2 and Art Class 10 have no NCERT textbook; see `emptyReason` / notes in curriculum.json. No chapter titles were invented to fill these gaps.
- Legacy API fields are preserved: `subjectsByBand` (ordered union per band), flat `chapters` (with `band`, `subject`, `title`, `topics` array), `resources`, `tutorTopics` (English only), `roadmap`, `words`. New exact fields: `subjectsByClass`, `classes`, `meta`. The server should prefer `subjectsByClass` for /api/subjects?class=N, since a band union is not exact per class (server not edited here).
