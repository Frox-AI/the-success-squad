# The Success Squad with Abhishek Sir

Free CBSE learning platform, Classes 1 to 10, all subjects except Sanskrit
and Hindi (English only since 2026-12-14; see the auth/Hindi-removal section). Full Node.js project: Express API + React/Vite frontend.
No single-file build, no hard-coded data in components: the frontend fetches
everything from the API.

## Run it

Unzip the complete package so `app/` and `papers-index/` sit side by side,
then:

```bash
cd app
npm install
npm run build   # builds the React frontend into dist/
npm start       # Express server: API + frontend on http://localhost:3000
```

Development (hot reload, API proxied):

```bash
npm start          # terminal 1: API on :3000
npm run dev:client # terminal 2: Vite on :5173
```

## Project structure

```
server/index.js        Express API + static hosting of dist/
data/questions.json    322 original questions (see below)
data/curriculum.json   subjects by band, chapters, resources, tutor topics, words, roadmap
data/papers-seed.json  23 verified official CBSE Class X 2025-26 paper links
data/doubts.json       file-backed doubt store (written by POST /api/doubts)
src/App.jsx            register hero, contents index, journey, slides, diagram, sections
src/components/        Practice (bank + mock), Papers, Teacher, GamesTutor
src/components/coss/   verbatim coss ui registry components (see COMPONENT_SOURCES.md)
src/components/alignui/ verbatim AlignUI docs components (see COMPONENT_SOURCES.md)
src/index.css          one token set; every library themed onto it
```

## API

| Endpoint | What |
|---|---|
| `GET /api/health` | status, question/paper counts, papers origin |
| `GET /api/classes` | classes 1-10 with bands |
| `GET /api/subjects?class=` | subjects for a class (Sanskrit excluded) |
| `GET /api/chapters?class=&subject=&q=` | chapters, searchable |
| `GET /api/questions?class=&subject=&difficulty=&type=&q=&page=&per=` | question bank, paginated |
| `GET /api/questions/meta` | counts by class/subject/type, Hindi coverage |
| `GET /api/papers?class=&subject=&year=&type=&q=&page=&per=` | papers index, filters + facets + pagination |
| `GET/POST /api/doubts` | doubt centre, file-backed |
| `GET/POST /api/tutor` | prepared demo topics, honestly labelled, no AI API |
| `GET /api/resources` `/api/words` `/api/roadmap` `/api/stats` | library, game words, roadmap, live counts |

Papers: the server reads `../papers-index/*.json` live on every request
(title, class, subject, year, type, source, url). The complete package ships
`papers-index/` beside `app/` with **10,605 indexed papers** (verified
2026-12-13: 10,605 unique URLs, 0 Sanskrit; 1,474 official CBSE, the rest
third-party sources labelled by source). Keep the two folders side by side.
If `papers-index/` is missing, the server falls back to
`data/papers-seed.json`: 23 links verified 2026-12-13 from the official CBSE
page https://cbseacademic.nic.in/SQP_CLASSX_2025-26.html.
Papers are never hosted or copied here; every row links out with attribution.

## Question bank

322 original questions, written for this project, not copied from papers or
books. Every question: class, subject, chapter, difficulty, type, 4 options,
correct answer, explanation, in English AND Hindi (322/322 Hindi coverage).

- By class: 1:22, 2:22, 3:26, 4:26, 5:26, 6:36, 7:36, 8:36, 9:46, 10:46
- By type: 279 MCQ, 29 case-based, 14 assertion-reason (board-style types for
  Classes 9-10, modelled on the CBSE pattern with original wording)
- Subjects: Mathematics 69, English 64, Hindi 64, Science 39, Social Science
  34, Computer Science 24, Environmental Studies 20, Information Technology 8

## The five libraries, really used

All themed to one register/textbook token set (warm paper `#faf6ec`, ink navy
`#1b2a4a`, marigold `#e8a020`, red ink `#b3372a`, blackboard dark mode).

| Library | Version | What it renders on the page |
|---|---|---|
| daisyUI | 5.8.3 (Tailwind v4 plugin) | Custom `register` + `blackboard` themes; `btn`, `badge`, `select`, `input`, `join` pagination, vertical `steps` in Learn |
| Ant Design | antd 6.7.3 + icons 6.3.4 | `ConfigProvider` tokens; teacher's register `Table` (row selection, filters, sorter, pagination, summary), `Statistic` counts, mock-test results `Table` + `Progress` ring |
| HeroUI | @heroui/react 3.2.9 + @heroui/styles 3.2.9 (v3, no provider) | `Card` anatomy (Header/Title/Description/Content/Footer) for Library resources and the AI Tutor panel; HeroUI `Button` variants |
| coss ui | registry copy-paste (Base UI 1.9.0) | Verbatim registry components in `src/components/coss/`: command palette (Ctrl+K, "Find in this book", grouped results, footer shortcuts), header `Avatar`, outline `Button`, `Kbd` |
| AlignUI | docs copy-paste | Verbatim docs components in `src/components/alignui/`: Doubt Centre form with `Label.Root/Asterisk/Sub`, `Input.Root/Wrapper`, `Select.Root/Trigger/Content/Item`, `Textarea.Root` + `CharCounter`, token CSS mapped to register values |

Component provenance (exact URLs, HTTP status, verbatim vs adapted):
see `COMPONENT_SOURCES.md`. AlignUI has no upstream Agent Skill; its installed
skill was built from official AlignUI docs, and the components above were
extracted verbatim from those docs' installation blocks.

## Design

"The school register and the textbook contents page." Roll-number class picker
as the hero signature, driving the whole page. Contents-page subject index
with dotted leaders and chapter counts computed from the API. Ruled exercise
paper, red-ink margin notes, Fraunces display + Hind body, blackboard dark
mode. Sections vary hard: register table, scroll journey of textbook pages,
contents index, exam-paper questions, answer-sheet mock palette, full-bleed
blackboard papers band, games, tutor card, letter-style doubt form, teacher
table. No card-grid walls, no invented metrics or testimonials.

## 13-skill evidence log

1. **hallmark**: read `~/workspace/custom-skills/hallmark/SKILL.md` +
   `upstream/skills/hallmark/references/redesign.md`. Ran
   `scripts/theme.mjs deal --genre editorial`: dealt Hum, Werkstatt, Studio;
   Werkstatt's square register rules + Studio's roman-serif proof paper support
   the register identity (parent brief overrides a dealt theme). Stamp is line 1
   of `src/index.css`. Ran `scripts/sloplint.mjs` on source (index.css, App.jsx,
   4 component files): first run 22 FAIL / 2 REFLEX; fixed colour literals,
   middle-dot strings, glued arrows, uppercase micro-label, em dashes, emoji
   icon; final **0 FAIL, 1 WARN** (gate 70 false positive: the doubt form does
   POST to `/api/doubts`). Sloplint on `dist/index.html` alone reports the
   missing stamp because the stamp lives in the external CSS source and the
   minifier strips comments; recorded honestly. Render-tier sloplint not run:
   no headless browser on this machine.
2. **ui_ux_pro_max**: ran `scripts/search.py "education kids learning platform
   playful" --design-system` earlier; it recommended claymorphism + Baloo 2,
   which the user rejected as AI slop, so it is **overridden** here. Ran
   `search.py "education children accessibility touch targets" --domain ux`:
   applied 44px-class targets (min-h-11/12), 8px+ gaps, contrast-checked tokens.
3. **taste_skill**: read `SKILL.md`. Applied: signature register on first
   screen, equal content edges (max-w-6xl everywhere), 2px hover lift on roll
   cells, red-ink underline draw, no generic card wall.
4. **jakub_skills**: read better-ui / better-typography / better-accessibility
   SKILL.md files. Applied exact values: display line-height 1.12, heading
   letter-spacing -0.015em, `text-wrap: balance/pretty`, 16px inputs (iOS zoom
   guard), tabular numbers, 2px focus ring, skip link, reduced-motion block.
5. **scroll_world**: read `SKILL.md`. Upstream is scroll-scrubbed AI video
   (paid generation); adapted with no paid services: scroll drives turning
   textbook pages with a contents-rail progress bar, transform/opacity only.
6. **frontend_slides**: read `SKILL.md` + `bold-template-pack/selection-index.json`.
   Academy intro is 16:9 chapter-opener slides with keyboard/button navigation,
   counter and page-turn animation. Adapted from fixed 1920x1080 scaling to a
   responsive 16:9 stage so it works inside the page.
7. **diagram_design**: read `SKILL.md`. Learning-loop diagram is inline SVG,
   custom-skinned to register tokens (not the default paper/ink/accent skin),
   per its style-guide gate.
8. **archify**: partial install (download stopped at user's "skip these two"
   for the last two skills). `archify --help` works; `archify examples` fails
   (missing `scripts/render-examples.mjs`), `archify guide workflow` fails
   (missing `recipes/scenarios.mjs`). Applied its workflow conventions to the
   learning loop: typed nodes, directed edges, loop-back edge, dark/light safe.
   No validated Archify output is claimed.
9. **coss_ui**: read coss + coss-particles SKILL.md and
   `references/primitives/command.md`. Fetched real registry JSON
   (command, button, kbd, spinner, input, avatar, autocomplete, scroll-area,
   all HTTP 200) and copied source verbatim into `src/components/coss/`;
   command palette follows particle `p-command-1` structure.
10. **alignui**: read installed skill (built from official docs; no upstream
    SKILL.md exists) + official docs for label/input/textarea/select (HTTP 200).
    Components extracted verbatim from docs installation blocks into
    `src/components/alignui/`; AlignUI token names defined in `src/index.css`
    with register values. CLI not run over the app CSS (it overwrites config).
11. **daisyui**: read component docs (button, steps) + colors SKILL.md from the
    installed skill. Real plugin: `@plugin "daisyui"` with custom `register`
    and `blackboard` themes using semantic tokens; real `btn/badge/select/
    input/join/steps` classes throughout.
12. **heroui**: read installed v3 skill; ran its
    `scripts/get_component_docs.mjs Button` and `... Card` to confirm v3
    variants and Card anatomy. Real `@heroui/react` + `@heroui/styles` imports,
    no v2 provider, oklch variables themed to register tokens.
13. **ant_design**: read component-lookup skill; fetched official Table docs
    (row selection, density, filter/sort, summary, empty state). Real `antd`
    with `ConfigProvider` identity tokens; teacher table + mock results table.

## Verification (2026-12-13)

- `npm install`: succeeds (registry reachable). Node v24.22.1, npm 10.9.4.
- `npm run build`: succeeds. Bundle: JS 1,273 kB (gzip 409 kB), CSS 693 kB
  (gzip 73 kB). Large because five real libraries ship; reported, not hidden.
- Server started; curl 200 on `/`, `/api/health`, `/api/classes`,
  `/api/subjects?class=6`, `/api/chapters?class=10`,
  `/api/questions?class=10`, `/api/questions/meta`, `/api/papers`,
  `/api/tutor` (GET + POST Hindi), `/api/doubts` (POST + GET), `/api/stats`.
- Counts: **322 questions** (all with Hindi), **10,605 papers** indexed in
  the sibling `papers-index/` folder (API verified serving all 10,605,
  `/api/health` papersOrigin `papers-index`).
- Hallmark sloplint on source: **0 FAIL, 1 WARN** (see evidence log).
- No headless browser available on this machine, so no screenshot check;
  layout verified by build + API only. Not claimed otherwise.

## Honest placeholders

- AI Tutor is a prepared-topics demo. No AI API, no impersonation of Abhishek Sir.
- Email accounts/auth are real since 2026-12-14 (see below); Google
  sign-in + mobile OTP are still a later phase. Teacher register is a
  counts preview, not a real dashboard.
- Live classes: no provider or schedule chosen; empty state, no invented dates.
- YouTube: channel not connected; no videos shown.
- Library files: summaries listed, downloads not published yet.
- Contact details, privacy/terms text: to be supplied by the academy.
- Community: open since 2026-12-14 night with teacher moderation (see platform section below).

## Rework 2026-12-14 (user review: overlays, boring, flat, one congested page, papers must not redirect)

- **Full redesign**: cream/Fraunces/register identity replaced with flat
  colour worlds (marigold, rani pink, peacock teal, chilli, leaf, royal
  indigo; no gradients), Archivo 900 + Baloo 2 (Devanagari display) + Hind,
  offset hard shadows, sticker labels in-flow, code-drawn SVG squad.
  Hallmark redesign flow + taste + jakub better-ui read and applied
  (evidence: sloplint gate 48 tokenisation, gate 62 .js-scoped reveal,
  gate 18 ticker pause, hover-only effects behind @media (hover:hover)).
- **Split pages** (react-router-dom): /, /learn, /practice, /mock-test,
  /papers, /papers/view, /games, /tutor, /doubts, /teacher. Each page its
  own colour identity; overlays eliminated (journey/slides/stickers in-flow).
- **Papers inside the website, no redirect**: GET /api/papers/view?url=
  (exact-allowlist vs index, SSRF-safe) proxies PDFs, extracts embedded PDFs
  from HTML pages, or serves a sanitized reader; disk cache 500MB cap;
  download through our server; attribution on every paper.
  Coverage sampled 148 papers across ALL 18 sources: 132 OK
  (24 pdf, 51 pdf-extracted, 57 reader), 16 fail — estimated
  **9,828/10,605 in-site from this VM's IP**. Remainder is LearnCBSE +
  CBSETuts bot-blocking this datacenter IP (Imunify360 evidence; intermittent
  even here; Wayback fallback in place). Re-run server/coverage-check.mjs
  from the deployment IP to confirm.
- **Questions from sample papers**: 330 real questions extracted from
  official CBSE Class 10 SQPs 2026-27, 2025-26, 2024-25, 2023-24 and
  2022-23 (Maths Std/Basic, Science, Social Science, English), answers from
  official marking schemes, labelled "From CBSE sample papers" with source
  paper + URL per question (scripts/extract-questions.py,
  data/questions-extracted.json). +174 added 2026-12-14 from the three
  older sessions (2024-25: 58, 2023-24: 64, 2022-23: 52; Maths 71,
  Science 44, Social Science 44, English 15), each eyeball-reviewed;
  figure/table-dependent, garbled-layout and two source-flawed questions
  excluded with reasons in the extractor's MANUAL_EXCLUDE. The original
  156 (2026-27/2025-26) are unchanged, ids sqp-001..sqp-156 stable.
  Hindi A/B: 0 — legacy-font garbled extraction, excluded honestly.
  **Total questions: 652** (322 original + 330 CBSE SQP); served after
  Hindi exclusion: **588** (258 original + 330 CBSE SQP).
- Verification 2026-12-14: build OK; SSR render / = 32,790 chars with
  PADHAI headline; deep links 200; /api/health questions=478 papers=10605;
  paper view spot checks: CBSE PDF 200, StudiesToday pdf-extracted 200,
  Vedantu pdf-extracted 200, LearnCBSE 502 upstream_blocked (honest error,
  retry in UI, no redirect); non-allowlisted URL 403.
  Sloplint owned files 0 FAIL (2 FAILs in verbatim vendor files, untouched).
  Real-browser visual check still required before user approval
  (verified_web_delivery rule; parent agent browser-tests).
- Fix pass 2026-12-14 (after browser verification): excluded subject
  (blueprint) guarded server-side in subjects/chapters/questions/papers/
  facets + client-side in state, and removed from all UI copy; no
  "Open original"/redirect action anywhere in the viewer (in-site read +
  download + attribution only); paper viewer assigns iframe src after
  mount with loading overlay + one auto-remount if load never fires;
  Papers/Practice/Learn show skeletons until first fetch resolves (no
  0/empty-state flash); hero colour worlds deepened, white-text contrast
  rani 7.74 / teal 8.77 / chilli 7.51 / leaf 8.16 / indigo 10.59,
  ink-on-marigold 10.31 (all >= 4.5:1); Word Builder always renders
  (skeleton, then API words or built-in fallback). Verified: build OK,
  health 478/10605, SSR /games renders Speed Maths + Word Builder.

## Backend auth + Hindi removal + books API (2026-12-14)

Direction change: proper mobile app, email login, Hindi removed, English
only. Server-side changes in `server/index.js` (existing web app and paper
viewer unchanged in behaviour, minus Hindi content):

### Email auth (real, no fakes)

- `POST /api/auth/register {name,email,password,classLevel?}` → 201
  `{token,user}`; `POST /api/auth/login` → 200 `{token,user}`;
  `GET /api/auth/me` (Bearer) → `{user}`;
  `PATCH /api/auth/me {name?,classLevel?,goal?,preferences?}` → `{user}`;
  `POST /api/auth/logout` → `{ok:true}`.
- Passwords: scrypt via `node:crypto` (N=16384, r=8, p=1, 64-byte key),
  per-user 16-byte random salt, `timingSafeEqual` verify, dummy-hash verify
  for unknown emails. Plain passwords are never stored or returned;
  `passHash`/`salt` are never in any response.
- Token: JWT-style HS256 (HMAC-SHA256 via `node:crypto`, no new dependency),
  30-day expiry, `jti` per token. Secret from env `AUTH_SECRET`, else
  generated once and persisted to `data/.auth-secret` (mode 0600).
  **Exclude `data/.auth-secret` and `data/users.json` from any zip/repo**
  (both are in `.gitignore`).
- User store: `data/users.json`, atomic writes (tmp file + rename, 0600),
  fields `{id,name,email,passHash,salt,classLevel,goal,preferences,createdAt}`.
- Validation: email format, password ≥ 8 chars, class 1–10, duplicate email
  → 409, wrong password/unknown email → generic 401, in-memory rate limit
  20 auth attempts / 15 min / IP → 429.
- Logout: in-memory denylist of token `jti`s until expiry (verified: token
  works before logout, 401 after). Known limitation, stated plainly: the
  denylist is lost on server restart, so a logged-out token would work
  again after a restart until its 30-day expiry. Persisting the denylist
  (or a per-user token version) is a follow-up.
- **No SMTP is configured, so there is deliberately no email verification
  or password-reset endpoint. Nothing is faked.** Add a mail provider
  before promising either.
- CORS enabled on `/api/*` (`Authorization` allowed) for the mobile app.

### Hindi removal (English only, Sanskrit exclusion kept)

Same guard pattern as Sanskrit, now one exclusion regex
(`sanskrit|hindi|Devanagari range`) applied to subjects, chapters,
resources (subject + language + title), questions, papers
(subject + title + language, incl. facets and the paper-viewer allowlist),
tutor topics (Hindi steps/keys dropped), words, roadmap, books, and doubt
submissions. Hindi translation fields (`question_hi`, `options_hi`,
`explanation_hi`) are stripped from served questions. Exact counts:

| Surface | Before | Removed | After |
|---|---|---|---|
| Questions served | 652 (322 original + 330 CBSE SQP) | 64 Hindi-subject (all original) | **588** (258 original + 330 CBSE SQP) |
| Papers served | 10,605 | 1,501 (1,466 Hindi subject + 29 Hindi in title/language + 6 Devanagari-titled Hindi-medium) | **9,104** |
| Subjects per band | 7–8 incl. Hindi in all 4 bands | Hindi ×4 | 6–7, no Hindi |
| Chapters | 24 | 3 Hindi | 21 |
| Resources | 10 | 3 Hindi-language (1 Hindi subject + 2 Hindi-medium) | 7 |
| Papers seed fallback | 23 | 9 (Hindi A/B ×4 + Hindi-medium ×5) | 14 |

Question subjects after: Mathematics 199, English 105, Science 120,
Social Science 112, Computer Science 24, Environmental Studies 20,
Information Technology 8. Grep proof (2026-12-14, test instance):
`/api/subjects`, `/api/chapters`, `/api/resources`, `/api/questions/meta`,
`/api/questions?per=100`, `/api/papers?per=100`, `/api/tutor`, `/api/words`,
`/api/roadmap`, `/api/stats`, `/api/books/meta`, `/api/health` each contain
**0** occurrences of "hindi", **0** Devanagari characters, **0** "sanskrit".
A Hindi paper URL through `/api/papers/view` → 403 `not_allowlisted`.
Note: other language papers (French, Urdu, Tamil, …) remain in the papers
index; only Hindi (and Sanskrit) were removed, per instruction.
`GET /api/questions/meta` no longer returns a `hindi` field.

### Books API

- `GET /api/books?class=&subject=&q=&page=&per=`, `GET /api/books/:id`,
  `GET /api/books/meta` (total, byClass, bySubject, byClassSubject,
  bySource, `present` flag). Reads `data/books.json` with an mtime cache,
  so the file is picked up without a restart when it lands; schema-tolerant
  (array or `{books|items}`, `class`/`classLevel`,
  `url`/`pdfUrl`/`readUrl`/`link`/`sourceUrl`, missing `id` synthesised as
  `book-<n>`). Hindi/Sanskrit books are filtered out like everything else.
- `GET /api/books/view?url=` — read proxy, SSRF-safe: only URLs present
  verbatim in `books.json`, http/https, no private hosts, redirects
  re-validated (max 5), 60 MB cap, 60 s timeout. PDFs served inline with
  Range support; HTML served script-less under a sandbox CSP; anything
  else is an honest JSON error. In-memory LRU cache (256 MB) so range and
  repeat reads don't re-download (`X-Book-Cache: hit|miss`).
- At the time of this change `data/books.json` had **not yet landed**
  (parallel books agent), so `/api/books/meta` honestly returned
  `{total:0, present:false, note:"data/books.json not present yet…"}`.
  The API was verified end-to-end against an isolated fixture copy
  (3 served of 4, Hindi book filtered, meta/list/by-id correct, real CBSE
  PDF proxied 200 `application/pdf` 960,352 bytes, cached range read
  206 in ~5 ms). Re-verify counts once the real 650-book file lands.

### Health + Expo web export

- `GET /api/health` → `{ok, service, questions, papers, papersOrigin,
  books, users}`.
- If `../mobile/dist/index.html` exists, it is served at `/app` with SPA
  fallback (checked lazily per request, so a later mobile build needs no
  API restart; `/app` redirects to `/app/`). Absent export falls through
  to the existing web app. Verified with a fixture export in the isolated
  copy; the real `mobile/dist` had not landed yet at this change.

### Test evidence (2026-12-14, test instance on port 3100)

Register 201 (no hash/salt in response) → `GET /me` with token 200 →
no-token 401 → wrong password 401 → unknown email 401 (same message) →
login 200 → PATCH class 7→8 + goal + preferences 200 → PATCH class 42
400 → duplicate register (different case) 409 → short password 400 →
bad email 400 → logout 200 → same token after logout 401 → books meta
200 (empty, `present:false`) → book view non-allowlisted 403 → health
200 `{questions:414, papers:9104, books:0, users:1}` → subjects/chapters/
resources/questions/papers/tutor/stats all Hindi-free (grep above) →
English CBSE paper still views in-site 200 PDF. Test user
(`test-auth-remove-me@example.com`) deleted from `users.json` afterwards;
production server restarted on port 3000 with the new code.

## Improvement phase (2026-12-14): reader, curriculum, books alignment

### Native reader backend (`server/reader.js`)

Actual paper/book **content** served as data the app renders itself —
page images (`pdftoppm`), extracted text (`pdftotext`), article blocks —
never a viewer frame or redirect. `url` must exactly match a
papers-index or books.json URL (SSRF-safe allowlist). Papers reuse
paper-viewer.js via loopback; NCERT books resolve to official chapter
PDFs fetched lazily per section (`sections[]`, per-section `pageCount`
filled when opened, `?section=NN`); Internet Archive/Open Library
copies resolve via metadata, lending-restricted items honestly return
`kind:'metadata'`. Also: `GET /api/search`, per-user
bookmarks/notes/downloads/progress (auth), reader cache stats
(800 MB LRU cap under `data/reader-cache/`).

`GET /api/reader/download?url=[&section=NN]` (added in integration)
streams the document itself as an attachment through this server: PDF
bytes, article → `.txt`, NCERT with `section` → that chapter PDF,
NCERT without → all chapters merged with `pdfunite` (cached);
metadata-only → honest 409. `info` also carries `downloadUrl`.

**Coverage check** (`server/coverage-check.mjs`,
`server/reader-coverage.json`, 16 samples): **11 pass / 3 metadata /
2 fail**.

| Result | Source | Sample | Kind | Pages |
|---|---|---|---|---|
| pass | CBSE Academic (official) | Class 10 English 2020-21 SQP | pdf | 19 |
| pass | CBSE Academic (official) | Class 10 English 2021-22 SQP | pdf | 14 |
| pass | StudiesToday | Class 10 English Communicative 2026-27 | pdf | 14 |
| pass | StudiesToday | Class 10 English Language & Literature 2026-27 | pdf | 20 |
| pass | Vedantu | Class 10 Maths Term 1 | pdf | 23 |
| pass | Vedantu | Class 10 Science Term 1 | pdf | 15 |
| pass | Extramarks | Class 10 English sample paper (x2) | article | 1 |
| fail | LearnCBSE | Class 10 English SA1 (x2) | — | bot-check page from source |
| pass | NCERT | Mridang (Class 1) | pdf (sections) | per chapter |
| pass | NCERT | Health and Physical Education (Class 10) | pdf (sections) | per chapter |
| pass | Internet Archive | The participation of young boys in sports | pdf | 276 |
| metadata | Internet Archive | Sports stories… | metadata | lending-restricted |
| metadata | Open Library | Bedtime stories | metadata | no readable copy |
| metadata | Open Library | The Olympics a History of the Games | metadata | no readable copy |

Integration re-test (live server, port 3000): CBSE English 2020-21 SQP
info pdf/19 + page JPEG 153,975 B + text 2,388 chars + download
895,246 B `%PDF-` attachment; NCERT Mridang info sections 01–09
(pageCount null until opened) → `section=01` pageCount 14, page JPEG
115,058 B, text 729 chars, chapter download 2,947,895 B `%PDF-`.

### Accurate curriculum API

`data/curriculum.json`: **65 subject slots, 731 chapters**,
`subjectsByClass` is the source of truth. `GET /api/subjects?class=N`
returns that class's exact subjects (Class 1 = 4, Class 6 = 8,
Class 10 = 7, no Skill Education); no-param returns `subjectsByClass`.
`GET /api/chapters?class=&subject=` returns that class + subject's
chapters from the detailed `classes` data (Class 10 Mathematics = 14);
class-only / subject-only / `q` / `band` / no-param calls still work.
Health/stats report `subjects: 11, subjectSlots: 65, chapters: 731`.
`DELETE /api/auth/me` added (account deletion; token denylisted).

### Books aligned to the 65 slots

Exactly **10 per slot = 650**, subjects matching `subjectsByClass`
exactly per class, 0 Hindi/Sanskrit, 0 duplicate ids (programmatically
verified). Computer (3–5) + Computer Science (6–8) → Computational
Thinking and Artificial Intelligence, Computer Science (9–10) →
Information Technology; Class 1–2 EVS/Computer removed (40);
Vocational Education 6–8 + Skill Education 9 added (40: NCERT Kaushal
Bodh/Vikas verified by official zip HEAD + 36 Open Library books).
Sources: NCERT 63, Open Library 583, Internet Archive 4; covers 560.
See `data/BOOKS.md`; `scripts/index-books.py` encodes the same mapping.

### Integration verification (2026-12-14)

Health `{questions:414, papers:9104, books:650, users:0, subjects:11,
subjectSlots:65, chapters:731}`; subjects class 1/6/10 as above;
chapters Class 10 Mathematics = 14; `/api/search?q=algebra` → 26 hits
(15 books, 7 papers, 2 questions, 2 chapters); auth register 201 →
login 200 → me 200 → delete 200 → login after delete 401 (test user
removed, users back to 0); mobile `tsc --noEmit` clean, games logic
tests 67/67, `export:web` rebuilt `dist` with baseUrl `/app`.

### Fix pass: NCERT reader hang + games catalog (2026-12-14 evening)

Browser verification found NCERT Maths Class 10 Ch1 stuck
"Preparing Chapter 1…" >155s, Games showing old kid-game names,
NCERT cover = inside chapter page, sidebar lighting Sample papers
while reading a book, pager overlapping page bottom.

Root causes + fixes:
- NCERT http via VM proxy measured ~17 KB/s single-stream (https to
  ncert.nic.in fails through proxy); 1.5–4.2 MB chapter PDFs took
  55–120s+, and `downloadBuffer` retries (8 × 90s) had no overall
  deadline, so first open could hang ~12 min. Archive.org's
  `ncert-<code>` mirror is fast (~336 KB/s) but is the OLD edition
  (jemh101 = 19pp vs current NCERT Ch1 = 9pp), so it is NOT used.
  Fix: `downloadParallel` in `server/reader.js` — concurrent Range
  chunks (≥256 KB, resumable per chunk) under a hard 100s deadline;
  `downloadBuffer` gained the same overall deadline; NCERT section
  probe HEAD timeout 20s→8s. Client `fapi` gained AbortController
  timeouts (35s default, 115s reader info) with honest error +
  Retry; section loading shows elapsed seconds and a Retry button
  after 30s. First open now completes or fails 504 with Retry,
  never hangs.
- Measured (curl, localhost): fresh C10 Maths Ch9 (1.84 MB) info
  19.7s (sequential Ch7 2.15 MB was 55.0s before fix), cached info
  0.003s, page1 render 0.30s, cached page1 0.003s. Pre-warmed cache:
  C10 Maths Ch1–3 + Ch7 + Ch9, C10 Science Ch1 (4.16 MB, 94.5s alone;
  first attempt under parallel pre-warm contention hit the 100s
  deadline and returned honest 504, retry succeeded), C10 English
  First Flight Ch1, C10 SST Contemporary India Ch1, C9 Maths Ch1 —
  info+page1 all 200, subsequent opens instant.
- Games: source catalog already wired Sudoku/Chess/2048/Quiz Battle
  (+ Speed Maths, Word Builder); browser saw kid names from a stale
  service-worker bundle. SW cache bumped v2→v3, web export rebuilt;
  bundle grep: Sudoku/Chess/2048/Quiz Battle/Speed Maths/Word
  Builder present, Number Quest/Memory Match/Science Sprint/Map
  Explorer = 0. Games logic tests 67/67, tsc clean.
- NCERT books render a generated title cover (NCERT · subject ·
  class) instead of the archive.org inside-page thumbnail.
- Sidebar/topbar: reader route lights Books for `kind:'book'`,
  Sample papers for papers.
- Reader scroll padding-bottom raised (155 desktop / 215 mobile)
  so the floating pager clears page content.

## Login in both + public hosting (2026-12-14 evening)
- One email account for website + APK: onboarding now ends on
  "Log in or sign up" (primary) with "Continue as guest" secondary;
  same AuthScreen both form factors; token persisted (AsyncStorage /
  localStorage on web), revalidated via /api/auth/me on restore
  (401 clears session, offline keeps cached profile); avatar initials
  + name in desktop sidebar, account rows in More/Settings; logout
  denylists token server-side. Password rule aligned to server (8+).
- Server production-ready: DATA_DIR env for all writable state
  (users/sync stores/doubts/caches; READER_CACHE_DIR/PAPER_CACHE_DIR
  overrides), AUTH_SECRET required (>=32 chars) in production,
  trust proxy, helmet-style headers, CORS preflight for native app,
  graceful SIGTERM, /api/health includes auth status.
- Deploy package at success-squad/ root: Dockerfile (builds Expo web
  export, poppler-utils runtime, /data volume), .dockerignore,
  render.yaml (free blueprint, generated AUTH_SECRET), fly.toml,
  DEPLOY.md (3 steps for Heitik + honest free-tier limits).
  Docker not available on this VM: image build untested here;
  start command simulated locally with PORT/DATA_DIR/AUTH_SECRET.

## Roles, admin, community, settings, email OTP (2026-12-14 night)

Server modules: `server/stores.js` (shared DATA_DIR JSON stores, atomic
0600 writes), `server/platform.js` (admin/community/etc.),
`server/otp.js` (email OTP). `server/index.js` mounts platform + OTP,
and mounts `server/youtube.js` / `server/live.js` if present (each
exports a `register(app, ctx)` function; a missing/broken optional
module logs a warning and the core server still runs).

### One account, admin claimed by signing up (no demo account)

There is **no seeded/demo/second account**. Roles are
`student | teacher | admin` on the user record, plus `disabled`.
Heitik claims admin by signing up in the app (website or APK — same
account) with **froxai07@gmail.com**: any email in the `ADMIN_EMAILS`
env var (comma-separated; **default `froxai07@gmail.com`**) is made
admin automatically at registration/OTP signup, and a pre-existing
account with that email and no role is promoted on server start.
Everyone else starts as student; an admin promotes teachers via
`PATCH /api/admin/users/:id {role}`. JWTs carry `role`, but role and
`disabled` are re-read from the user record on every request, so
promotion/demotion/disable applies to existing tokens immediately.
Disabled users get 403 on login and on any authenticated request.
Student hitting an admin/teacher API = 403; unauthenticated = 401.

### Email OTP login (SMTP) — owner setup

`GET /api/auth/config` → `{otpEnabled, passwordLogin}` (UI shows the
OTP option only when true). `POST /api/auth/otp/request {email}` sends
a 6-digit code (HMAC-hashed at rest in `otp.json`, 10-min expiry,
3 requests/15 min per email+IP, max 5 verify attempts, one-time use);
`POST /api/auth/otp/verify {email, code}` creates the account if new
(student, or admin for `ADMIN_EMAILS`) or logs in, returning the same
`{token, user}` as password login. Sending is real SMTP via nodemailer
(installed dependency). **Until SMTP env vars are set, the request
endpoint honestly returns `503 {error:"OTP email not configured"}` —
no code is ever returned in a response.** `OTP_DEV_MODE=true`
(default off, local testing only) logs the code to the server console
instead of emailing; never enable it publicly.

Set these env vars on the host (Render/Fly dashboard or `.env`):

| Var | Gmail (App Password) | Resend SMTP |
|---|---|---|
| `SMTP_HOST` | `smtp.gmail.com` | `smtp.resend.com` |
| `SMTP_PORT` | `587` | `587` |
| `SMTP_USER` | `froxai07@gmail.com` | `resend` |
| `SMTP_PASS` | 16-char Gmail App Password (Google Account → Security → 2-Step Verification → App passwords; NOT the normal Gmail password) | Resend API key (`re_…`) |
| `SMTP_FROM` | `froxai07@gmail.com` (optional; defaults to SMTP_USER) | a verified-domain sender, e.g. `Success Squad <login@yourdomain>` |

Also set `ADMIN_EMAILS=froxai07@gmail.com` explicitly in production
(same as the default) so the claim rule is visible in host config.

### Platform APIs

| Endpoint | Who | What |
|---|---|---|
| `GET /api/admin/stats` | teacher+ | users by role/disabled, posts/comments/reports, announcements, assignments, live sessions (count, or null if live module absent), content counts questions/papers/books/chapters |
| `GET /api/admin/users?role=&q=` | admin | all users, never password hashes |
| `PATCH /api/admin/users/:id {role?,disabled?}` | admin | promote/demote/disable; cannot demote or disable yourself |
| `GET /api/announcements?class=` | auth | newest first |
| `POST/PATCH/DELETE /api/admin/announcements[/:id]` | teacher+ | `{title, body, classLevel?}` |
| `GET /api/assignments?class=&subject=` | auth | includes `myDone`, `doneCount`, sorted by due date |
| `POST /api/admin/assignments` | teacher+ | `{title, description, classLevel, subject, dueDate}` |
| `DELETE /api/admin/assignments/:id` | admin | |
| `POST /api/assignments/:id/done` | auth | toggle done (or `{done:true|false}`), persisted per user |
| `GET /api/timetable?class=` | auth | entries for a class (all classes without param) |
| `PUT /api/admin/timetable` | teacher+ | `{classLevel, entries:[{day,period,subject,time}]}` replaces that class |
| `GET /api/leaderboard` | auth | opt-in students only; XP = correct 10 / attempt 2 / assignment done 20, from progress + assignments; `me` always shows own XP. Opt in via `PATCH /api/auth/me {leaderboardOptIn:true}` |
| `GET /api/notifications` | auth | derived: announcements + assignments due ≤7 days not done + upcoming/live sessions; newest first, `unreadCount` |
| `POST /api/notifications/read` | auth | mark all read |
| `GET /api/settings` | auth | `{channelUrl, channelId, channelTitle, youtubeStreamKeySet}` — stream key itself never returned |
| `PUT /api/admin/settings` | admin | `{channelUrl?, channelId?, channelTitle?, youtubeStreamKey?}`; channelId auto-derived from a `/channel/UC…` URL; empty key clears it |
| `GET /api/community/posts?class=&subject=&q=&page=&per=` | auth | pinned first, `likeCount/commentCount/myLike` |
| `POST /api/community/posts {text,classLevel,subject}` | auth | 1000-char cap, profanity/spam filter, 10 posts/hr/user |
| `POST /api/community/posts/:id/like` | auth | toggle |
| `GET/POST /api/community/posts/:id/comments` | auth | 500-char cap, same filter, 30/hr |
| `POST /api/community/posts/:id/report {reason}` | auth | deduped per reporter |
| `POST /api/admin/community/posts/:id/pin` | teacher+ | toggle or `{pinned}` |
| `DELETE /api/admin/community/posts/:id`, `DELETE /api/admin/community/comments/:id` | teacher+ | moderation (deleting a post resolves its reports) |
| `GET /api/admin/community/reports?status=` | teacher+ | moderation queue |

Stores under `DATA_DIR` (atomic writes, mode 0600): `settings.json`
(channel fields + server-only stream key; the YouTube module shares
this file), `community.json`, `announcements.json`,
`assignments.json`, `timetable.json`, `otp.json`, plus existing
`users.json`/`progress.json`. Community seeds 3 welcome posts by the
"Success Squad" system author on first start (once only — deleting
them does not bring them back). Register/login/me/OTP responses all
include `role`, `disabled`, `leaderboardOptIn`.

### Test evidence (2026-12-14, isolated DATA_DIR, port 3102)

76/76 API checks passed with temporary accounts only (all deleted
afterwards; isolated users store back to `[]`, production users
untouched at 0): unauth 401s; register student vs `ADMIN_EMAILS`
admin (env-overridden to a temp address for the test — no account was
created for the owner); JWT role claim; student 403 on 7 admin
endpoints; stats incl. content 414/9104/650/731 and live-session
count; users list hash-free; promote teacher; invalid role 400;
self-demote 400; disable → login 403 + token 403 → re-enable;
announcements CRUD; assignments create/list/`myDone` toggle,
teacher-delete 403 vs admin-delete 200; timetable PUT/GET/invalid
400; leaderboard XP 30 (assignment 20 + correct attempt 10), hidden
before opt-in, rank 1 after; notifications derived + unread → read →
0; settings stream key set but absent from every response,
channelId derived, file mode 600; community seed pinned-first,
post/like/comment/report/pin/delete flows, profanity + link-spam +
length rejections, 10/hr rate limit 429. OTP: unconfigured → 503
`OTP email not configured` and `otpEnabled:false`; dev-mode request
200 (code only in server log) → wrong code 401
(`attemptsRemaining:4`) → right code 200 created student + JWT →
`/me` 200 → code reuse 401 → OTP admin claim for the temp
`ADMIN_EMAILS` address → request rate limit 429 on 4th/15 min →
5 wrong attempts destroys the code → temp users deleted, store `[]`.
Real SMTP delivery is untested until the owner sets the env vars
above (nothing is faked in the meantime).
