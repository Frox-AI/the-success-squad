// Owner website controls + app update system (server half).
//
// Registered from index.js via registerSiteConfig(app, ctx); ctx supplies
// requireRole (admin gate). State is one JSON store, site-config.json,
// under DATA_DIR via stores.js, read fresh per request and written
// atomically — so an admin edit takes effect immediately, no restart,
// and survives redeploys wherever DATA_DIR is persistent.
//
// Public reads (no auth — the website/PWA/APK poll these before login):
//   GET /api/app-version  -> appVersion object (update popup / reload
//                            banner data for installed apps + web)
//   GET /api/site-config  -> site object (feature flags, banner,
//                            custom home sections, maintenance mode)
// Admin writes (requireRole("admin") only, partial updates):
//   PUT /api/admin/app-version
//   PUT /api/admin/site-config
//
// Maintenance mode is deliberately UI-level only: these APIs (and every
// other API) stay up while it is on, so the admin can always sign in
// and turn it back off. Clients show the maintenance screen to
// non-admins and let admins bypass it.
import { randomUUID } from "node:crypto";
import { readStore, writeStore } from "./stores.js";

const STORE = "site-config.json";
const nowIso = () => new Date().toISOString();
const cleanStr = (v, max) => String(v ?? "").trim().slice(0, max);
const isObj = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const FEATURE_KEYS = ["videos", "live", "community", "games", "tools", "books", "papers"];
// Banner colours the clients know how to render. No yellow (owner rule).
const BANNER_COLOURS = ["mint", "coral", "ice", "violet", "teal"];
const MAX_CUSTOM_SECTIONS = 20;

const defaultAppVersion = () => ({
  currentServerVersion: "1.0.2",
  latestApkVersion: "1.0.2",
  apkUrl: "https://muse.ai/files/1525404043983525/29837571495868765/aiheo1kb81lmmvscul48q4al/the-success-squad-v1.0.2.apk",
  changelog: "",
  forceUpdate: false,
  minSupportedVersion: "1.0.0",
  updatedAt: null,
});
const defaultSite = () => ({
  features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])),
  banner: { enabled: false, title: "", text: "", link: "", colour: "mint" },
  customSections: [],
  maintenance: { enabled: false, message: "" },
  updatedAt: null,
});

/** Empty, an http(s) URL, or a root-relative path ("/downloads/app.apk").
 *  Protocol-relative "//host/…" is rejected — it is not root-relative. */
function validLink(v) {
  if (typeof v !== "string") return false;
  const s = v.trim();
  if (s === "") return true;
  if (/[\s\u0000-\u001f\u007f]/.test(s)) return false;
  if (s.startsWith("/")) return !s.startsWith("//");
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/* ---- defensive merge: stored file may be missing/partial/older shape.
   Anything unrecognised falls back to the safe default, so the public
   endpoints always return the full documented shape. ---- */
function sanitiseAppVersion(raw) {
  const d = defaultAppVersion();
  if (!isObj(raw)) return d;
  for (const k of ["currentServerVersion", "latestApkVersion", "minSupportedVersion"]) {
    if (typeof raw[k] === "string" && VERSION_RE.test(raw[k])) d[k] = raw[k];
  }
  if (typeof raw.apkUrl === "string" && validLink(raw.apkUrl)) d.apkUrl = raw.apkUrl.trim();
  if (typeof raw.changelog === "string") d.changelog = raw.changelog.slice(0, 2000);
  if (typeof raw.forceUpdate === "boolean") d.forceUpdate = raw.forceUpdate;
  if (typeof raw.updatedAt === "string") d.updatedAt = raw.updatedAt;
  return d;
}

function sanitiseSection(raw) {
  if (!isObj(raw)) return null;
  const title = cleanStr(raw.title, 120);
  if (!title) return null;
  const buttonLink = typeof raw.buttonLink === "string" ? raw.buttonLink.trim() : "";
  return {
    id: cleanStr(raw.id, 100) || randomUUID(),
    title,
    text: cleanStr(raw.text, 1000),
    buttonText: cleanStr(raw.buttonText, 60),
    buttonLink: validLink(buttonLink) ? buttonLink : "",
  };
}

function sanitiseSite(raw) {
  const d = defaultSite();
  if (!isObj(raw)) return d;
  if (isObj(raw.features)) {
    for (const k of FEATURE_KEYS) {
      if (typeof raw.features[k] === "boolean") d.features[k] = raw.features[k];
    }
  }
  if (isObj(raw.banner)) {
    const b = raw.banner;
    d.banner = {
      enabled: typeof b.enabled === "boolean" ? b.enabled : false,
      title: cleanStr(b.title, 120),
      text: cleanStr(b.text, 500),
      link: typeof b.link === "string" && validLink(b.link) ? b.link.trim() : "",
      colour: BANNER_COLOURS.includes(b.colour) ? b.colour : "mint",
    };
  }
  if (Array.isArray(raw.customSections)) {
    d.customSections = raw.customSections
      .slice(0, MAX_CUSTOM_SECTIONS)
      .map(sanitiseSection)
      .filter(Boolean);
  }
  if (isObj(raw.maintenance)) {
    d.maintenance = {
      enabled: typeof raw.maintenance.enabled === "boolean" ? raw.maintenance.enabled : false,
      message: cleanStr(raw.maintenance.message, 500),
    };
  }
  if (typeof raw.updatedAt === "string") d.updatedAt = raw.updatedAt;
  return d;
}

function loadConfig() {
  const raw = readStore(STORE, null);
  return {
    appVersion: sanitiseAppVersion(isObj(raw) ? raw.appVersion : null),
    site: sanitiseSite(isObj(raw) ? raw.site : null),
  };
}
const saveConfig = (cfg) => writeStore(STORE, cfg);

export function registerSiteConfig(app, ctx) {
  const adminOnly = ctx.requireRole("admin");
  const bad = (res, error) => res.status(400).json({ error });

  /* ---------------- public reads ---------------- */
  app.get("/api/app-version", (req, res) => {
    res.json(loadConfig().appVersion);
  });
  app.get("/api/site-config", (req, res) => {
    res.json(loadConfig().site);
  });

  /* ---------------- admin: app version / updates ---------------- */
  app.put("/api/admin/app-version", adminOnly, (req, res) => {
    const body = req.body;
    if (!isObj(body)) return bad(res, "Send a JSON object with the fields to update.");
    const cfg = loadConfig();
    const next = { ...cfg.appVersion };

    for (const k of ["currentServerVersion", "latestApkVersion", "minSupportedVersion"]) {
      if (body[k] === undefined) continue;
      if (typeof body[k] !== "string" || !VERSION_RE.test(body[k].trim())) {
        return bad(res, `${k} must look like 1.2.3 (major.minor.patch).`);
      }
      next[k] = body[k].trim();
    }
    if (body.apkUrl !== undefined) {
      if (!validLink(body.apkUrl)) {
        return bad(res, "apkUrl must be empty, an http(s) URL, or a root-relative path like /downloads/the-success-squad.apk.");
      }
      next.apkUrl = body.apkUrl.trim();
    }
    if (body.changelog !== undefined) {
      if (typeof body.changelog !== "string") return bad(res, "changelog must be text.");
      next.changelog = body.changelog.trim().slice(0, 2000);
    }
    if (body.forceUpdate !== undefined) {
      if (typeof body.forceUpdate !== "boolean") return bad(res, "forceUpdate must be true or false.");
      next.forceUpdate = body.forceUpdate;
    }
    next.updatedAt = nowIso();
    try {
      saveConfig({ ...cfg, appVersion: next });
    } catch {
      return res.status(500).json({ error: "Could not save. Try again." });
    }
    res.json(next);
  });

  /* ---------------- admin: site controls ---------------- */
  app.put("/api/admin/site-config", adminOnly, (req, res) => {
    const body = req.body;
    if (!isObj(body)) return bad(res, "Send a JSON object with the fields to update.");
    const cfg = loadConfig();
    const next = {
      ...cfg.site,
      features: { ...cfg.site.features },
      banner: { ...cfg.site.banner },
      maintenance: { ...cfg.site.maintenance },
    };

    if (body.features !== undefined) {
      if (!isObj(body.features)) return bad(res, "features must be an object of true/false flags.");
      for (const [k, v] of Object.entries(body.features)) {
        if (!FEATURE_KEYS.includes(k)) {
          return bad(res, `Unknown feature "${k}". Known features: ${FEATURE_KEYS.join(", ")}.`);
        }
        if (typeof v !== "boolean") return bad(res, `features.${k} must be true or false.`);
        next.features[k] = v;
      }
    }

    if (body.banner !== undefined) {
      if (!isObj(body.banner)) return bad(res, "banner must be an object.");
      const b = body.banner;
      if (b.enabled !== undefined) {
        if (typeof b.enabled !== "boolean") return bad(res, "banner.enabled must be true or false.");
        next.banner.enabled = b.enabled;
      }
      if (b.title !== undefined) next.banner.title = cleanStr(b.title, 120);
      if (b.text !== undefined) next.banner.text = cleanStr(b.text, 500);
      if (b.link !== undefined) {
        if (!validLink(b.link)) {
          return bad(res, "banner.link must be empty, an http(s) URL, or a root-relative path.");
        }
        next.banner.link = b.link.trim();
      }
      if (b.colour !== undefined) {
        if (!BANNER_COLOURS.includes(b.colour)) {
          return bad(res, `banner.colour must be one of: ${BANNER_COLOURS.join(", ")}.`);
        }
        next.banner.colour = b.colour;
      }
    }

    if (body.customSections !== undefined) {
      if (!Array.isArray(body.customSections)) return bad(res, "customSections must be an array.");
      if (body.customSections.length > MAX_CUSTOM_SECTIONS) {
        return bad(res, `customSections can hold at most ${MAX_CUSTOM_SECTIONS} sections.`);
      }
      const sections = [];
      const seenIds = new Set();
      for (const raw of body.customSections) {
        if (!isObj(raw) || !cleanStr(raw.title, 120)) {
          return bad(res, "Every custom section needs a title.");
        }
        if (raw.buttonLink !== undefined && !validLink(raw.buttonLink)) {
          return bad(res, "section buttonLink must be empty, an http(s) URL, or a root-relative path.");
        }
        const section = sanitiseSection(raw);
        // Preserve the client's id (stable React keys / edits), but never
        // let two sections share one.
        if (seenIds.has(section.id)) section.id = randomUUID();
        seenIds.add(section.id);
        sections.push(section); // array order = display order
      }
      next.customSections = sections;
    }

    if (body.maintenance !== undefined) {
      if (!isObj(body.maintenance)) return bad(res, "maintenance must be an object.");
      if (body.maintenance.enabled !== undefined) {
        if (typeof body.maintenance.enabled !== "boolean") {
          return bad(res, "maintenance.enabled must be true or false.");
        }
        next.maintenance.enabled = body.maintenance.enabled;
      }
      if (body.maintenance.message !== undefined) {
        next.maintenance.message = cleanStr(body.maintenance.message, 500);
      }
    }

    next.updatedAt = nowIso();
    try {
      saveConfig({ ...cfg, site: next });
    } catch {
      return res.status(500).json({ error: "Could not save. Try again." });
    }
    res.json(next);
  });
}
