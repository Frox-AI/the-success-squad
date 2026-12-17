// Email OTP login: POST /api/auth/otp/request + /verify,
// GET /api/auth/config.
//
// Honesty rules:
//  - Codes are 6 digits, stored ONLY as an HMAC hash (otp.json under
//    DATA_DIR, 0600 via stores.js), 10-minute expiry, max 5 verify
//    attempts, then the code is destroyed.
//  - Request rate limit: 3 per 15 minutes per email+IP.
//  - Sending is real SMTP via nodemailer (SMTP_HOST/PORT/USER/PASS/FROM).
//    If SMTP is not configured the request endpoint returns an honest
//    503 — it never pretends to send and NEVER returns the code.
//  - OTP_DEV_MODE=true (default OFF, local testing only) logs the code
//    to the server console instead of emailing it. Never enable it on a
//    public deployment: anyone with log access could sign in as anyone.
//  - Verify creates the account on first use (student, or admin when
//    the email is in ADMIN_EMAILS) or logs the existing account in,
//    returning the same {token, user} shape as password login.
import { randomInt, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
import { readStore, writeStore } from "./stores.js";

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const REQUEST_LIMIT = 3;
const REQUEST_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const smtpConfig = () => ({
  host: process.env.SMTP_HOST || "",
  port: Number(process.env.SMTP_PORT) || 587,
  user: process.env.SMTP_USER || "",
  pass: process.env.SMTP_PASS || "",
  from: process.env.SMTP_FROM || process.env.SMTP_USER || "",
});
const smtpConfigured = () => {
  const c = smtpConfig();
  return Boolean(c.host && c.user && c.pass);
};
const devMode = () => process.env.OTP_DEV_MODE === "true";

let transporter = null;
function getTransporter() {
  if (!transporter) {
    const c = smtpConfig();
    transporter = nodemailer.createTransport({
      host: c.host,
      port: c.port,
      secure: c.port === 465, // 465 = implicit TLS, 587 = STARTTLS
      auth: { user: c.user, pass: c.pass },
    });
  }
  return transporter;
}

export function registerOtp(app, ctx) {
  const { getUsers, saveUsers, signToken, publicUser, roleForNewUser, hashPassword, hashOtp, validClassLevel, isAdminEmail } = ctx;

  if (devMode()) {
    console.warn("[OTP] OTP_DEV_MODE=true — codes are logged to this console. Local testing only, never in production.");
  }

  // otp.json: { [email]: {hash, expiresAt, attempts, createdAt} }
  const loadOtps = () => {
    const store = readStore("otp.json", {});
    return store && typeof store === "object" && !Array.isArray(store) ? store : {};
  };
  const saveOtps = (store) => writeStore("otp.json", store);

  const requestLog = new Map(); // `${email}|${ip}` -> [timestamps]
  function requestRateLimited(email, ip) {
    const key = `${email}|${ip}`;
    const now = Date.now();
    const recent = (requestLog.get(key) || []).filter((t) => now - t < REQUEST_WINDOW_MS);
    if (recent.length >= REQUEST_LIMIT) {
      requestLog.set(key, recent);
      return true;
    }
    recent.push(now);
    requestLog.set(key, recent);
    return false;
  }

  app.get("/api/auth/config", (req, res) => {
    res.json({
      otpEnabled: smtpConfigured() || devMode(),
      passwordLogin: true,
    });
  });

  app.post("/api/auth/otp/request", async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (!smtpConfigured() && !devMode()) {
      return res.status(503).json({ error: "OTP email not configured" });
    }
    if (requestRateLimited(email, req.ip || req.socket?.remoteAddress || "unknown")) {
      return res.status(429).json({ error: "Too many codes requested. Try again in a few minutes." });
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const store = loadOtps();
    // A fresh request invalidates any previous code for this email.
    store[email] = {
      hash: hashOtp(email, code),
      expiresAt: Date.now() + CODE_TTL_MS,
      attempts: 0,
      createdAt: new Date().toISOString(),
    };
    saveOtps(store);

    if (devMode()) {
      // Server-side only, for local curl testing. Never in the response.
      console.log(`[OTP_DEV_MODE] Login code for ${email}: ${code} (expires in 10 minutes)`);
    }
    if (smtpConfigured()) {
      try {
        await getTransporter().sendMail({
          from: smtpConfig().from,
          to: email,
          subject: `${code} is your Success Squad login code`,
          text:
            `Your The Success Squad login code is ${code}.\n\n` +
            "It expires in 10 minutes. If you did not ask for this code, ignore this email.",
        });
      } catch (err) {
        // Honest failure: kill the code so a half-sent state can't be used.
        const s = loadOtps();
        delete s[email];
        saveOtps(s);
        console.error("[OTP] SMTP send failed:", err?.message || err);
        return res.status(502).json({ error: "Could not send the login email. Try again in a few minutes." });
      }
    }
    res.json({ ok: true, expiresInSeconds: CODE_TTL_MS / 1000 });
  });

  app.post("/api/auth/otp/verify", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: "Enter the 6-digit code from your email." });

    const store = loadOtps();
    const entry = store[email];
    if (!entry || entry.expiresAt <= Date.now()) {
      if (entry) { delete store[email]; saveOtps(store); }
      return res.status(401).json({ error: "That code has expired. Request a new one." });
    }
    const expected = Buffer.from(entry.hash, "hex");
    const given = Buffer.from(hashOtp(email, code), "hex");
    const ok = expected.length === given.length && timingSafeEqual(expected, given);
    if (!ok) {
      entry.attempts = (entry.attempts || 0) + 1;
      const remaining = MAX_ATTEMPTS - entry.attempts;
      if (remaining <= 0) delete store[email];
      saveOtps(store);
      return res.status(401).json({
        error: remaining > 0
          ? "Incorrect code. Check your email and try again."
          : "Too many incorrect attempts. Request a new code.",
        attemptsRemaining: Math.max(0, remaining),
      });
    }
    delete store[email]; // one-time use
    saveOtps(store);

    const users = getUsers();
    let user = users.find((u) => u.email === email);
    let created = false;
    if (user?.disabled) {
      return res.status(403).json({ error: "This account has been disabled. Contact your teacher." });
    }
    if (!user && isAdminEmail && isAdminEmail(email)) {
      // Admin email must claim via password signup + claim code from
      // server logs; OTP must not squat/claim it.
      return res.status(403).json({ error: "Owner email: sign up with password and the admin claim code from the server logs." });
    }
    if (!user) {
      const nameIn = String(req.body?.name || "").trim().slice(0, 80);
      const classLevel = req.body?.classLevel;
      if (classLevel !== undefined && !validClassLevel(classLevel)) {
        return res.status(400).json({ error: "Class must be between 1 and 10." });
      }
      // Password-less account: store a hash of random bytes nobody knows,
      // so password login can never succeed for an OTP-only account
      // (there is no password-reset flow to abuse either).
      const { salt, passHash } = hashPassword(randomBytes(32).toString("hex"));
      user = {
        id: randomUUID(),
        name: nameIn || email.split("@")[0],
        email, passHash, salt,
        role: roleForNewUser(email), disabled: false, leaderboardOptIn: false,
        classLevel: classLevel == null ? null : Number(classLevel),
        goal: "", preferences: {}, createdAt: new Date().toISOString(),
        authMethod: "otp",
      };
      users.push(user);
      created = true;
      try { saveUsers(); } catch {
        users.splice(users.indexOf(user), 1);
        return res.status(500).json({ error: "Could not create your account. Try again." });
      }
    }
    res.json({ token: signToken(user), user: publicUser(user), created });
  });
}
