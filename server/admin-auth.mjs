// Admin-Authentifizierung (ohne Abhängigkeiten).
//  ADMIN_USER            Benutzername (Standard: "admin")
//  ADMIN_PASSWORD_HASH   scrypt-Hash, erzeugen mit: node admin.mjs hash-password
//  ADMIN_SESSION_SECRET  ≥ 32 zufällige Zeichen (HMAC für Sitzungs-Cookies)
// Das Klartext-Passwort steht NIRGENDS im Code oder Repo.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(password).normalize("NFKC"), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password, stored) {
  const parts = String(stored ?? "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64");
  let actual;
  try {
    actual = scryptSync(String(password ?? "").normalize("NFKC"), Buffer.from(saltB64, "base64"), expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function safeEqualStr(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function adminConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD_HASH && (process.env.ADMIN_SESSION_SECRET ?? "").length >= 32);
}

/** Prüft Benutzer + Passwort. Gibt bei fehlender Konfiguration immer false zurück. */
export function checkAdminCredentials(username, password) {
  if (!adminConfigured()) return false;
  const userOk = safeEqualStr(String(username ?? "").trim().toLowerCase(), (process.env.ADMIN_USER || "admin").toLowerCase());
  const passOk = verifyPassword(password, process.env.ADMIN_PASSWORD_HASH); // immer ausführen (Timing)
  return userOk && passOk;
}

const SESSION_MS = 12 * 60 * 60_000;
const sign = (data) => createHmac("sha256", process.env.ADMIN_SESSION_SECRET).update(data).digest("base64url");

export function createSession() {
  const payload = Buffer.from(JSON.stringify({ u: process.env.ADMIN_USER || "admin", exp: Date.now() + SESSION_MS, n: randomBytes(8).toString("hex") })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySession(token) {
  if (!adminConfigured() || !token || !token.includes(".")) return false;
  const [payload, sig] = token.split(".");
  if (!safeEqualStr(sig, sign(payload))) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof exp === "number" && exp > Date.now();
  } catch {
    return false;
  }
}

export function sessionCookie(token, secure) {
  return `nox_admin=${token}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${secure ? "; Secure" : ""}`;
}

export const clearCookie = (secure) => `nox_admin=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`;

export function readCookie(req, name) {
  const raw = req.headers.cookie ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return "";
}
