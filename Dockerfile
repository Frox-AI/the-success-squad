# The Success Squad — one image serves website (/app) + API (/api) so the
# SAME email account works on the website and in the mobile APK.
# Build context = this folder (success-squad/), containing app/, mobile/,
# papers-index/. See DEPLOY.md.

# ---- Stage 1: build the Expo web export (the website) ----
FROM node:20-bookworm-slim AS webbuild
WORKDIR /build/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
# baseUrl "/app" comes from mobile/app.json experiments.baseUrl
RUN npm run export:web

# ---- Stage 2: runtime (Express API + static website) ----
FROM node:20-bookworm-slim AS runtime
# poppler-utils provides pdftoppm/pdftotext for the native paper/book reader
RUN apt-get update \
 && apt-get install -y --no-install-recommends poppler-utils ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /srv/success-squad

# Server dependencies only (express, compression, undici are what
# app/server/*.js imports; the React web deps in app/package.json are not
# needed at runtime, so install just these three, pinned to app ranges).
COPY app/package.json ./app/package.json
RUN cd app && npm install --no-audit --no-fund --omit=dev \
      express@^5.3.0 compression@^1.8.2 undici@^8.14.1 \
 && npm cache clean --force

# Server code + seed/content data (NOT users/caches — those are state)
COPY app/server/ ./app/server/
COPY app/public-site/ ./app/public-site/
COPY app/data/books.json app/data/curriculum.json app/data/questions.json \
     app/data/questions-extracted.json app/data/questions-authored-wave6.json \
     app/data/questions-authored-wave7.json app/data/questions-authored-wave8.json \
     app/data/chapter-notes.json app/data/formulas.json app/data/words.json \
     app/data/papers-seed.json ./app/data/
# Papers index (9,104 papers after Hindi removal; server filters again)
COPY papers-index/papers.json ./papers-index/papers.json
# Website build from stage 1, served at /app (root redirects there)
COPY --from=webbuild /build/mobile/dist/ ./mobile/dist/

# Writable state: users.json, bookmarks/notes/progress/downloads,
# doubts, reader + paper caches. Point DATA_DIR at a persistent volume
# on hosts that offer one; on free ephemeral disks it resets on redeploy.
ENV DATA_DIR=/data
RUN mkdir -p /data && chown -R node:node /data /srv/success-squad
VOLUME ["/data"]
USER node

# Hosts inject PORT (Render/Fly/Railway). AUTH_SECRET is REQUIRED in
# production — the server refuses to start without it (see DEPLOY.md).
ENV PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "app/server/index.js"]
