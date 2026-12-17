// Shared JSON store helpers for The Success Squad server modules.
//
// Writable state lives in DATA_DIR when set (public hosting: point it at a
// persistent volume), otherwise in app/data next to the seed/content JSON.
// Every module (index.js, platform.js, youtube.js, live.js, reader.js)
// must resolve writable files through here so they all agree on the
// directory and on atomic writes (tmp file + rename, mode 0600 —
// settings.json holds the YouTube stream key, so keep it private).
//
// Store files (all under DATA_DIR):
//   users.json          accounts (owned by index.js auth)
//   settings.json       {channelUrl, channelId, channelTitle,
//                        youtubeStreamKey} — stream key is server-only,
//                        never returned by any API (masked flag only).
//                        The YouTube module reads/writes the channel
//                        fields in this same file via readStore/writeStore.
//   community.json      {seededAt, posts:[{...,likes:[userId],
//                        comments:[...]}], reports:[...]}
//   announcements.json  {items:[{id,title,body,classLevel,authorId,
//                        authorName,createdAt,updatedAt}]}
//   assignments.json    {items:[{id,title,description,classLevel,subject,
//                        dueDate,doneBy:[userId],authorId,authorName,
//                        createdAt,updatedAt}]}
//   timetable.json      {byClass:{"1":[entries...], ..., "10":[...]}}
//                        entry = {day, period, subject, time}
//   progress.json       {userId:[attempts]} (owned by reader.js)
//   site-config.json    {appVersion:{currentServerVersion,
//                        latestApkVersion, apkUrl, changelog, forceUpdate,
//                        minSupportedVersion, updatedAt},
//                        site:{features:{videos,live,community,games,
//                        tools,books,papers}, banner:{enabled,title,text,
//                        link,colour}, customSections:[{id,title,text,
//                        buttonText,buttonLink}], maintenance:{enabled,
//                        message}, updatedAt}}
//                        — owner update system + website controls
//                        (owned by site-config.js; public GETs, admin PUTs)
//   otp.json            {email:{hash,expiresAt,attempts}} — HMAC-hashed
//                       login codes only, never plain (owned by otp.js)
//   live.json / live-sessions.json
//                       live-class sessions (owned by live.js when it
//                       lands; platform.js reads them defensively for
//                       stats + notifications if present)
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(serverDir, "..");

/** Directory for writable state: $DATA_DIR, else app/data. */
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(appDir, "data");
/** Alias matching the older name used inside index.js / reader.js. */
export const stateDir = DATA_DIR;

mkdirSync(DATA_DIR, { recursive: true });

export const STORE_FILES = {
  users: "users.json",
  settings: "settings.json",
  community: "community.json",
  announcements: "announcements.json",
  assignments: "assignments.json",
  timetable: "timetable.json",
  progress: "progress.json",
};

export function storePath(name) {
  const file = STORE_FILES[name] || name;
  // Store names are fixed internal constants; refuse anything path-like.
  if (!/^[a-z0-9][a-z0-9-]*\.json$/i.test(file)) {
    throw new Error(`Invalid store name: ${name}`);
  }
  return path.join(DATA_DIR, file);
}

export function storeExists(name) {
  return existsSync(storePath(name));
}

/**
 * Read a JSON store fresh from disk (so modules sharing a file, e.g.
 * platform.js and youtube.js both touching settings.json, never serve
 * a stale in-memory copy). Returns `fallback` when the file is missing
 * or unparseable. Pass a factory function to get a fresh fallback object.
 */
export function readStore(name, fallback) {
  try {
    return JSON.parse(readFileSync(storePath(name), "utf8"));
  } catch {
    return typeof fallback === "function" ? fallback() : fallback;
  }
}

/** Atomically write a JSON store (tmp file + rename, mode 0600). */
export function writeStore(name, data) {
  const file = storePath(name);
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
  renameSync(tmp, file);
  return data;
}
