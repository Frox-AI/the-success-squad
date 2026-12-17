# The Success Squad — Mobile App

Expo React Native + TypeScript app for CBSE Classes 1–10, **English only**
(no Hindi, no Sanskrit anywhere in the UI; both are also filtered out of API
results client-side), **no yellow**, liquid-glass identity. Runs as a native
app (Expo/EAS) and as an installable PWA from the web export, which the
Express server serves at `/app`.

## Run it

```bash
cd mobile
npm install
npm start            # Expo dev server (scan QR with Expo Go)
npm run web          # browser dev
npm run typecheck    # tsc --noEmit
npm run export:web   # expo export --platform web + PWA injection -> dist/
```

API base URL: web export uses relative URLs (same origin as the Express
server). Native builds use `EXPO_PUBLIC_API_URL`, defaulting to
`http://localhost:3000` — set it to a LAN/public address for a real phone,
e.g. `EXPO_PUBLIC_API_URL=http://192.168.1.10:3000 npm start`.

## Installable PWA (shareable today)

`dist/` is built and left in place. It contains `manifest.json`, `sw.js`
(service worker: app shell cached, `/api/` always live), 192/512 maskable
icons, apple-touch-icon, theme-color `#061214`, and an in-app install button
that appears when the browser fires `beforeinstallprompt`. Serve `dist/` at
`/app` from the Express server and anyone with the link can install it to
their home screen. Note: re-running a bare `expo export` wipes the injected
PWA tags — always use `npm run export:web` (it runs `scripts/inject-pwa.mjs`).

## APK

A real debug-signed APK was built locally on 2026-12-14
(`com.successsquad.app`, ~59 MB, `the-success-squad.apk`) with
`~/workspace/tools/build-apk.sh` (offline Gradle + local Maven mirror).
Its API URL is baked as `http://localhost:3000`, so it needs a public
server URL + rebuild before it works on a real phone; Play release
signing is still a placeholder. `eas.json` is also configured with a
`preview` profile that produces an installable APK. Exact commands
(needs a free Expo account):

```bash
cd mobile
npm install -g eas-cli
eas login
eas build:configure        # links the project, writes extra.eas.projectId
# set EXPO_PUBLIC_API_URL in eas.json preview env to the public server URL first
eas build --platform android --profile preview   # -> downloadable .apk
eas build --platform android --profile production # -> Play Store .aab
```

Alternative with a local Android SDK + JDK 17 installed:
`npx expo prebuild --platform android && cd android && ./gradlew assembleRelease`.

## Screens (all wired to the live API, with loading/empty/error states)

- **Onboarding** — 4 steps, glass orb, spring transitions, progress dots,
  skip/back, class picker 1–10, goal selection; saved locally and to profile.
- **Email login / sign up** — validation, server error surfacing, token
  persisted in AsyncStorage. Guest mode browses everything; the UI says so.
- **Home** — greeting, continue-learning, live counts from `/api/health`,
  subject tiles, quick jumps, PWA install button.
- **Learn → Subject** — accurate per-class subjects (`/api/subjects?class=N`,
  65 slots; no EVS in Class 1, Vocational 6–8, Skill only in Class 9),
  chapters from `/api/chapters?class=&subject=`, plus linked books, practice
  questions and sample papers for that class + subject.
- **Books** — class + subject filters, cover grid, exactly 10 books per
  subject per class (650 total, aligned to the 65 curriculum slots);
  book detail; **native in-app reader** (page images + text mode rendered by
  the app itself — no iframe, no WebView, no redirect out).
- **Practice** — subject-filtered MCQs, answer reveal with explanation, score.
- **Sample papers** — search + subject filter, read page-by-page in the
  native reader, never a redirect out.
- **Mock test** — 10 questions, 10-minute timer, result screen.
- **Games** — six-game catalog with best scores: Sudoku, Chess vs an
  alpha-beta engine, 2048, Quiz Battle (real class questions from
  `/api/questions` vs a bot), Speed Maths (60s) and Word Builder
  (live `/api/words`).
- **Search / Flashcards / Daily challenge / Progress / My library /
  Bookmarks / Notes / Downloads** — global search across books, papers,
  questions and chapters; flip-card decks; five fresh questions a day;
  accuracy/streak/subject progress; local-first bookmarks, notes, recent
  reading and downloads with account sync when signed in.
- **Tutor** — honestly labelled demo; prepared step-by-step topics from
  `/api/tutor`, no fake AI claim.
- **Settings** — profile name/class (syncs via `PATCH /api/auth/me` when
  signed in), theme dark/light/system (glass works in both), animation
  Full/Gentle/Off (Off really disables springs/stagger; system reduced-motion
  always respected), notification preference toggles, account, replay onboarding.

Navigation is a lightweight custom tab + stack state machine (no nav library),
chosen so the web export stays clean. Floating glass tab bar with a spring
indicator pill.

## Design identity — liquid glass

Deep ink-teal ground (`#061214`) with mint / coral / ice ambient light sources;
frosted panes are real blur (`expo-blur` native, `backdrop-filter` web) with a
1px specular top edge and refraction-tinted border. Sora for display, Inter
for body. Lucide icons only, no emoji, 44px+ targets, safe areas, 390px-first
(max content width 560px). Icon/splash generated programmatically with
Python PIL: glass orb with an open-book mark, mint→coral, no yellow.

## Skill evidence log

Skills read before coding, and decisions they changed:

- **ui_ux_pro_max** — ran its design-system search
  (`education learning app glassmorphism dark`). It recommended claymorphism,
  indigo `#4F46E5`, Baloo 2/Comic Neue. **Rejected**: indigo/violet and a
  childish display face clash with the user's liquid-glass direction, the
  no-yellow rule's spirit, and Class 9–10 users. Kept its hard rules:
  44×44 targets, SVG icons never emoji, contrast, reduced-motion,
  bottom nav ≤5, visible labels + errors near fields, safe areas.
- **taste_skill** — "never violet", no generic template, show the real thing
  (live counts, real covers/papers, no invented metrics), one main action per
  screen, press/hover micro-motion. Drove the mint/coral/ice palette and the
  honest empty states instead of filler content.
- **hallmark** — floor rules applied: every colour/font through tokens
  (`src/theme.tsx`, no literal hex in screens), no purple-blue gradient, no
  card-in-card, no emoji icons, no invented metrics/testimonials, reduced
  motion fallback for every animation, sentence-case labels (no tracked-caps
  eyebrows), transform/opacity-only animation.
- **jakub_skills (better-motion)** — exact press scale `0.97`, springs with
  damping instead of bounce, stagger for lists, tab indicator travels while
  content swaps fast, motion never the only feedback channel (colour + icon
  also change on answers), reduced-motion removes entrances entirely.

## Libraries (installed versions)

expo 52.0.49 · react 18.3.1 · react-native 0.76.9 · react-native-web 0.19.13 ·
react-dom 18.3.1 · @expo/metro-runtime 4.0.1 · expo-blur 14.0.3 ·
expo-linear-gradient 14.0.2 · expo-font 13.0.4 · expo-asset 11.0.5 ·
expo-status-bar 2.0.1 · react-native-reanimated 3.16.7 ·
lucide-react-native 0.469.0 · react-native-svg 15.8.0 ·
@react-native-async-storage/async-storage 1.24.0 ·
react-native-safe-area-context 4.12.0 · react-native-webview 13.12.5 ·
@expo-google-fonts/sora + inter 0.2.3 · typescript (dev) · babel-preset-expo 12.0.12

## Verification

- `npx tsc --noEmit` — **pass** (strict).
- `npx expo export --platform web` — **pass**, `dist/` ≈ 5.9 MB, left built.
- PWA files served and fetched locally: `/`, `/manifest.json`, `/sw.js`,
  icons all 200; manifest/theme-color/SW registration present in `dist/index.html`.
- Live API smoke tests: `/api/health` OK; auth register/login verified against
  the real server (wrong-password error surfaces correctly);
  `/api/books` currently returns an empty library (`total: 0`,
  "data/books.json not present yet") — the Books screen shows its honest
  empty state until the library data lands, then renders exactly those books.
  The client accepts both `{books:[…]}` (contract) and `{items:[…]}`
  (current server paging shape).
- Not verified: visual render in a real browser/device (parent agent to
  screenshot), native Android/iOS build (no toolchain here — see APK above).

## Placeholders / honest gaps

- Tutor is a prepared-topics demo, labelled as such in-app; no AI API yet.
- Notification toggles save preferences; push delivery is not connected yet.
- Books library depends on the server's `books.json` (10/subject/class).
- `eas.json` preview `EXPO_PUBLIC_API_URL` points at localhost — change it to
  the public server URL before an EAS build for real phones.

## Improvement phase evidence (2026-12-14, integration)

- **Native reader** (`src/features.tsx` ReaderScreen): PDF page images with
  pinch/button zoom, page jump, text mode, bookmark-page, download through
  `/api/reader/download` (whole document, or the open NCERT chapter),
  article blocks, honest metadata-only state, desktop page rail.
  NCERT books show chapter-picker chips; a chapter's page count arrives
  when it is opened (`info?section=NN`) and first-open shows an explicit
  "prepared on first open, can take up to a minute" message. No iframe /
  WebView reader remains (grep: only the comment saying so).
- **Responsive glass website**: the same app is the website — desktop
  sidebar + two/three-column grids, tablet topbar, mobile floating tab
  bar; ambient drifting glass light, springs, tilt/shine press states,
  animated counters/bars/rings, flip cards (`src/motion.tsx`), all gated
  by Settings → Animation Full/Gentle/Off + system reduced-motion.
- **Curriculum accuracy**: subjects are per class, not band unions
  (Class 1 = 4, Class 6 = 8, Class 10 = 7 without Skill Education);
  Learn/Home/Books/Practice/Papers/Mock consume `/api/subjects?class=N`
  via `useSubjects` with the identical local table as instant fallback.
  Subject screens link chapters → books (10/slot) → practice questions →
  sample papers for the same class + subject.
- **Games**: catalog of 6 (Sudoku, Chess, 2048, Quiz Battle, Speed Maths,
  Word Builder) with persisted best scores/records on the cards;
  Quiz Battle is wired to `api.questions({class, per:50})`.
  Logic tests: `node src/games/__tests__/run-tests.mjs` → **67 passed,
  0 failed** (sudoku uniqueness, chess rules/engine, 2048 merges,
  quiz scoring/bot accuracy).
- **Verification (integration run)**: `npx tsc --noEmit` clean;
  `npm run export:web` succeeded (baseUrl `/app` preserved, bundle
  2.82 MB, PWA injection applied); served `/app/` 200 with the new
  catalog/subjects/reader strings in the bundle; health
  `{questions:414, papers:9104, books:650, subjects:11, subjectSlots:65,
  chapters:731}`; grep of `src/` + `App.tsx` for hindi/yellow finds only
  the exclusion filter and a design comment — no UI strings.
