/**
 * NOX Backend (Node ≥20, keine Abhängigkeiten).
 *
 *  POST /v1/trial/register   Trial an Geräte-Schlüssel binden (Neuinstallation setzt nicht zurück)
 *  POST /v1/vision/food      Foto → Lebensmittel (KI-Key bleibt auf dem Server)
 *  GET  /v1/pay/price        Live-Preis: 5 € in SOL und USDC
 *  POST /v1/pay/quote        Solana-Pay-Angebot (SOL oder USDC) über 5 €, eindeutige reference
 *  GET  /v1/pay/status       Zahlung on-chain prüfen (finalized) → Lizenz-Key + Token
 *  POST /v1/license/redeem   Lizenz-Key an Gerät binden → signiertes Token
 *  POST /v1/admin/unlock     Admin-Login in der App → Gerät dauerhaft freischalten
 *  GET  /pay                 Web-Bezahlseite
 *  GET  /admin               Admin-Bereich (Login, Key-Generator, Keys verwalten)
 *  GET  /health
 *
 * Konfiguration über Umgebungsvariablen – siehe .env.example
 */
import { createServer } from "node:http";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ceilDecimals, newLicenseCode, newReference, signLicense } from "./lib.mjs";
import { DECIMALS, USDC_MINT, eurPrice as eurPriceDefault, findPayment as findPaymentDefault, toBaseUnits } from "./solana.mjs";
import { createStore } from "./store.mjs";
import { parseFoodAnswer } from "./ai-json.mjs";
import {
  adminConfigured,
  checkAdminCredentials,
  clearCookie,
  createSession,
  readCookie,
  sessionCookie,
  verifySession,
} from "./admin-auth.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const RECEIVER = (process.env.SOLANA_RECEIVER || "").trim() || "A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs";
const PRICE_EUR = Number(process.env.PRICE_EUR || 5);
const TRIAL_DAYS = Number(process.env.TRIAL_DAYS || 14);
const QUOTE_MINUTES = Number(process.env.QUOTE_MINUTES || 30);
/** Zahlungen werden bis zu so vielen Tagen nach Angebotsablauf noch erkannt (Betrag ist im Angebot fixiert) */
const LATE_DAYS = Number(process.env.PAYMENT_LATE_DAYS || 7);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "capacitor://localhost,https://localhost,http://localhost")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);
/** "1", "true", "yes", "on" (beliebige Groß-/Kleinschreibung, Leerzeichen egal) */
export const envFlag = (v) => ["1", "true", "yes", "on"].includes(String(v ?? "").trim().toLowerCase());
/** Datei für GET /download (neueste Direkt-APK) */
const DOWNLOAD_APK_PATH = () => (process.env.DOWNLOAD_APK_PATH || "").trim() || join(__dir, "data", "nox-direct.apk");
const store = createStore(process.env.DATA_FILE || join(__dir, "data", "db.json"));
const db = store.db;
db.usedSignatures ??= {};
db.codes ??= {};

/** Für Tests austauschbar (gemockter RPC / Kurs) */
export const deps = { findPayment: findPaymentDefault, eurPrice: eurPriceDefault };
/** nur für Tests */
export const _db = db;

const HEX64 = /^[0-9a-f]{64}$/;
const DAY = 86_400_000;
const err = (status, message) => Object.assign(new Error(message), { status });

// --- simples Rate-Limit pro IP ---
const hits = new Map();
function limited(ip, key, max, windowMs) {
  const k = `${ip}|${key}`;
  const now = Date.now();
  const arr = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(k, arr);
  return arr.length > max;
}

function send(res, status, body, origin, extraHeaders = {}) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders };
  if (origin && (ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes("*"))) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

async function readJson(req, maxBytes) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > maxBytes) throw err(413, "Anfrage zu groß");
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw err(400, "Ungültiges JSON");
  }
}

function lifetimeToken(deviceKey, ref, source = "crypto") {
  return signLicense({ v: 1, kind: "lifetime", deviceKey, source, iat: Date.now(), ref });
}

function grantLifetime(deviceKey, info) {
  const d = (db.devices[deviceKey] ??= { firstSeen: Date.now(), platform: "unknown" });
  d.lifetime = { ...info, at: Date.now() };
  delete d.revokedAt;
  return d;
}

// ---------------- Handlers ----------------

async function trialRegister(body) {
  const { deviceKey, platform, localTrialStartedAt } = body;
  if (!HEX64.test(deviceKey ?? "")) throw err(400, "deviceKey ungültig");
  // TODO (empfohlen): Play Integrity Token (Android) bzw. App Attest (iOS) hier serverseitig prüfen.
  const now = Date.now();
  const local = Number(localTrialStartedAt);
  const plausibleLocal = Number.isFinite(local) && local > Date.UTC(2025, 0, 1) && local <= now ? local : now;
  const d = (db.devices[deviceKey] ??= { firstSeen: plausibleLocal, platform, lifetime: null });
  d.firstSeen = Math.min(d.firstSeen, plausibleLocal);
  d.lastSeen = now;
  store.save();
  return {
    trialStartedAt: d.firstSeen,
    trialEndsAt: d.firstSeen + TRIAL_DAYS * DAY,
    licenseToken: d.lifetime ? lifetimeToken(deviceKey, d.lifetime.ref, d.lifetime.source ?? "crypto") : undefined,
    // Vom Admin widerrufene Lizenz → App entfernt ihr lokales Token
    licenseRevoked: !d.lifetime && d.revokedAt ? true : undefined,
  };
}

const VISION_PROMPT = `Du analysierst ein Foto einer Mahlzeit für eine deutsche Fitness-App.
Antworte NUR mit einem JSON-Objekt {"items":[...]} ohne Markdown und ohne Gedankengänge.
Jedes Item: {"name": string (kurzer deutscher Name), "grams": number (geschätzte Portion), "kcal": number, "protein": number, "carbs": number, "fat": number} – Werte für die geschätzte Portion.
Mehrere Lebensmittel getrennt auflisten. Wenn kein Essen erkennbar ist: {"items":[]}.`;

/** Entfernt API-Keys aus beliebigem Text (Logs/Fehlermeldungen) */
export function scrubSecrets(text, ...secrets) {
  let out = String(text ?? "");
  for (const s of secrets) if (s && s.length >= 8) out = out.split(s).join("[redacted]");
  return out
    .replace(/sk-[A-Za-z0-9_\-]{8,}/g, "sk-[redacted]")
    .replace(/gsk_[A-Za-z0-9_\-]{8,}/g, "gsk_[redacted]")
    .replace(/(api[-_]?key=)[^&\s"']+/gi, "$1[redacted]")
    .replace(/(Bearer\s+)[A-Za-z0-9._\-]{8,}/g, "$1[redacted]");
}

/** generische Key-Prüfung (Groq gsk_…, OpenRouter sk-or-…, OpenAI sk-…): 20–200 Zeichen A–Z a–z 0–9 _ - . */
const AI_KEY_RE = /^[A-Za-z0-9_.-]{20,200}$/;
const MODEL_RE = /^[A-Za-z0-9_.:/@-]{1,120}$/;

/**
 * Allowlist der Anbieter für Kunden-Keys. Ein Kunden-Key wird AUSSCHLIESSLICH an die feste URL des Anbieters
 * gesendet, zu dem er gehört (Header X-AI-Provider oder Key-Präfix) – nie an VISION_API_URL oder andere Hosts.
 * URLs nur per Server-Env überschreibbar (GROQ_API_URL / OPENROUTER_API_URL / OPENAI_API_URL, z. B. für Tests).
 */
const AI_PROVIDERS = {
  groq: { url: "https://api.groq.com/openai/v1/chat/completions", model: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" }, env: "GROQ_API_URL" },
  openrouter: { url: "https://openrouter.ai/api/v1/chat/completions", model: "google/gemma-4-31b-it:free", env: "OPENROUTER_API_URL" },
  openai: { url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", env: "OPENAI_API_URL" },
};
const providerUrl = (id) => (process.env[AI_PROVIDERS[id].env] || "").trim() || AI_PROVIDERS[id].url;
function guessProvider(key) {
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("sk-or-")) return "openrouter";
  return "openai";
}

/**
 * Foto-Erkennung (optionaler Proxy). Die NOX-App ruft den gewählten Anbieter seit 1.2.1 DIREKT auf;
 * dieser Endpunkt bleibt für Web/Integrationen. Key-Herkunft pro Anfrage:
 *   1. Header "X-AI-Key" (kompatibel: "X-OpenAI-Key") = Key des Kunden – nur für diesen einen Aufruf an den
 *      zugehörigen Anbieter (Allowlist oben), nie gespeichert, nie geloggt.
 *   2. sonst Server-Konfiguration: VISION_API_URL + VISION_API_KEY (bzw. OPENAI_API_KEY) + VISION_MODEL (optional).
 */
async function visionFood(body, headers) {
  const userKey = String(headers["x-ai-key"] ?? headers["x-openai-key"] ?? "").trim();
  let url, key, model, extra, label;
  if (userKey) {
    if (!AI_KEY_RE.test(userKey)) throw err(400, "KI-Key hat ein ungültiges Format.");
    const wanted = String(headers["x-ai-provider"] ?? "").trim().toLowerCase();
    if (wanted && !AI_PROVIDERS[wanted]) throw err(400, "Unbekannter KI-Anbieter (erlaubt: groq, openrouter, openai).");
    const id = wanted || guessProvider(userKey);
    const p = AI_PROVIDERS[id];
    const m = typeof body.model === "string" ? body.model.trim() : "";
    if (m && !MODEL_RE.test(m)) throw err(400, "Ungültiger Modellname.");
    url = providerUrl(id);
    key = userKey;
    model = m || p.model;
    extra = m && m !== p.model ? undefined : p.extra;
    label = id;
  } else {
    key = (process.env.VISION_API_KEY || process.env.OPENAI_API_KEY || "").trim();
    if (!key) throw err(401, "Kein KI-Key: Bitte in der App unter Profil → KI-Anbieter einen Key hinterlegen (Groq ist kostenlos).");
    url = (process.env.VISION_API_URL || "").trim() || AI_PROVIDERS.openai.url;
    model = (process.env.VISION_MODEL || "").trim() || AI_PROVIDERS.openai.model;
    label = "server";
  }
  const image = String(body.image ?? "");
  if (!image.startsWith("data:image/")) throw err(400, "Bild fehlt");
  const base = {
    model,
    temperature: 0.2,
    max_tokens: 800,
    messages: [
      { role: "system", content: VISION_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "Welche Lebensmittel und wie viel Gramm? Antworte nur mit JSON." },
          { type: "image_url", image_url: { url: image } },
        ],
      },
    ],
  };
  // 1. Versuch mit JSON-Modus (+ Anbieter-Extras), bei 400/422 einmal ohne (Modell kann JSON-Modus evtl. nicht)
  const attempts = [{ ...base, response_format: { type: "json_object" }, ...(extra ?? {}) }, base];
  let res;
  for (let i = 0; i < attempts.length; i++) {
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify(attempts[i]),
      });
    } catch (e) {
      throw err(502, `KI-Dienst nicht erreichbar (${scrubSecrets(e?.message, key)})`);
    }
    if (res.ok || !(res.status === 400 || res.status === 422)) break;
  }
  // Upstream-Fehlertexte werden bewusst NICHT übernommen (können den Key enthalten)
  if (res.status === 401 || res.status === 403) throw err(401, "Der KI-Anbieter hat den Key abgelehnt – bitte Key prüfen.");
  if (res.status === 402) throw err(402, "Beim KI-Anbieter ist kein Guthaben bzw. kostenloses Kontingent mehr übrig.");
  if (res.status === 429) throw err(429, "Limit beim KI-Anbieter erreicht – kurz warten und erneut versuchen.");
  if (!res.ok) throw err(502, `KI-Dienst Fehler ${res.status} (${label})`);
  const data = await res.json().catch(() => ({}));
  const c = data.choices?.[0]?.message?.content;
  const content = Array.isArray(c) ? c.map((p) => (typeof p === "string" ? p : (p?.text ?? ""))).join("") : String(c ?? "");
  return { items: parseFoodAnswer(content) };
}

// ---------------- Zahlung ----------------

async function payPrice() {
  const [sol, usdc] = await Promise.all([deps.eurPrice("SOL"), deps.eurPrice("USDC")]);
  return {
    eur: PRICE_EUR,
    SOL: String(ceilDecimals(PRICE_EUR / sol, 5)),
    USDC: String(ceilDecimals(PRICE_EUR / usdc, 2)),
    recipient: RECEIVER,
    at: Date.now(),
  };
}

async function payQuote(body) {
  const asset = body.asset === "SOL" ? "SOL" : body.asset === "USDC" ? "USDC" : null;
  if (!asset) throw err(400, "asset muss SOL oder USDC sein");
  const deviceKey = HEX64.test(body.deviceKey ?? "") ? body.deviceKey : null;
  const price = await deps.eurPrice(asset);
  const amount = asset === "SOL" ? ceilDecimals(PRICE_EUR / price, 5) : ceilDecimals(PRICE_EUR / price, 2);
  const amountStr = asset === "SOL" ? amount.toFixed(5).replace(/0+$/, "").replace(/\.$/, "") : amount.toFixed(2);
  // Eindeutige reference je Checkout (zufälliger öffentlicher Schlüssel, Kollision praktisch ausgeschlossen)
  let reference;
  do reference = newReference();
  while (db.quotes[reference]);
  const now = Date.now();
  const q = {
    reference,
    asset,
    amount: amountStr,
    amountBase: toBaseUnits(amountStr, DECIMALS[asset]).toString(),
    eurRate: price,
    deviceKey,
    createdAt: now,
    expiresAt: now + QUOTE_MINUTES * 60_000,
    status: "pending",
  };
  db.quotes[reference] = q;
  store.save();
  const params = new URLSearchParams({ amount: amountStr });
  if (asset === "USDC") params.set("spl-token", USDC_MINT);
  params.set("reference", reference);
  params.set("label", "NOX");
  params.set("message", "NOX Lifetime Freischaltung");
  return {
    reference,
    recipient: RECEIVER,
    amount: amountStr,
    asset,
    splToken: asset === "USDC" ? USDC_MINT : undefined,
    expiresAt: q.expiresAt,
    eur: PRICE_EUR,
    solanaPayUrl: `solana:${RECEIVER}?${params.toString()}`,
  };
}

const checking = new Map(); // reference → Promise (keine parallelen RPC-Prüfungen pro Angebot)

async function payStatus(reference) {
  const q = db.quotes[reference];
  if (!q) throw err(404, "Unbekannte Zahlung");
  if (q.status === "pending" || q.status === "underpaid") {
    if (Date.now() > q.expiresAt + LATE_DAYS * DAY) {
      q.status = "expired";
      store.save();
    } else {
      if (!checking.has(reference)) {
        checking.set(
          reference,
          (async () => {
            const r = await deps.findPayment(
              { reference, recipient: RECEIVER, asset: q.asset, amountBase: q.amountBase, createdAt: q.createdAt },
              { isSignatureUsed: (sig) => Boolean(db.usedSignatures[sig]) && db.usedSignatures[sig] !== reference },
            );
            if (r.signature && q.status !== "confirmed") {
              db.usedSignatures[r.signature] = reference;
              q.status = "confirmed";
              q.signature = r.signature;
              q.received = r.received.toString();
              q.confirmedAt = Date.now();
              q.late = Date.now() > q.expiresAt;
              q.code = newUniqueCode();
              db.codes[q.code] = { source: "crypto", reference, createdAt: Date.now(), deviceKey: q.deviceKey ?? null };
              if (q.deviceKey) {
                grantLifetime(q.deviceKey, { ref: reference, source: "crypto", code: q.code });
                db.codes[q.code].redeemedAt = Date.now();
              }
              store.save();
            } else if (!r.signature && r.underpaid) {
              q.status = "underpaid";
              q.underpaid = { signature: r.underpaid.signature, received: r.underpaid.received.toString() };
              store.save();
            }
          })().finally(() => checking.delete(reference)),
        );
      }
      try {
        await checking.get(reference);
      } catch (e) {
        console.error("Zahlungsprüfung:", scrubSecrets(e?.message, process.env.SOLANA_RPC_URL));
        return { status: q.status, retry: true };
      }
    }
  }
  if (q.status === "underpaid") return { status: "underpaid", received: q.underpaid?.received, expected: q.amountBase, asset: q.asset };
  if (q.status !== "confirmed") return { status: q.status, expiresAt: q.expiresAt };
  return {
    status: "confirmed",
    signature: q.signature,
    licenseCode: q.code,
    licenseToken: q.deviceKey ? lifetimeToken(q.deviceKey, reference, "crypto") : undefined,
  };
}

// ---------------- Lizenz-Keys ----------------

function newUniqueCode() {
  let c;
  do c = newLicenseCode();
  while (db.codes[c]);
  return c;
}

async function licenseRedeem(body) {
  const code = String(body.code ?? "").trim().toUpperCase().replace(/\s+/g, "");
  const deviceKey = body.deviceKey;
  if (!HEX64.test(deviceKey ?? "")) throw err(400, "deviceKey ungültig");
  const c = db.codes[code];
  if (!c) throw err(404, "Key ungültig – bitte genau so eingeben, wie er angezeigt wurde (NOX-XXXX-XXXX-XXXX).");
  if (c.revokedAt) throw err(410, "Dieser Key wurde deaktiviert.");
  if (c.deviceKey && c.deviceKey !== deviceKey) throw err(409, "Dieser Key wurde bereits auf einem anderen Gerät eingelöst.");
  c.deviceKey = deviceKey;
  c.redeemedAt = c.redeemedAt ?? Date.now();
  const ref = c.reference ?? code;
  const source = c.source === "giveaway" ? "giveaway" : "crypto";
  grantLifetime(deviceKey, { ref, source, code });
  store.save();
  return { licenseToken: lifetimeToken(deviceKey, ref, source) };
}

function createKeys({ count, note }) {
  const n = Math.floor(Number(count));
  if (!(n >= 1 && n <= 500)) throw err(400, "Anzahl 1–500");
  const label = String(note ?? "").trim().slice(0, 80);
  const batch = newReference().slice(0, 10);
  const out = [];
  for (let i = 0; i < n; i++) {
    const code = newUniqueCode();
    db.codes[code] = { source: "giveaway", note: label, batch, createdAt: Date.now(), deviceKey: null };
    out.push(code);
  }
  store.save();
  return { batch, note: label, codes: out };
}

function listKeys() {
  const keys = Object.entries(db.codes)
    .map(([code, c]) => ({
      code,
      source: c.source ?? "crypto",
      note: c.note ?? "",
      batch: c.batch ?? "",
      createdAt: c.createdAt,
      redeemedAt: c.redeemedAt ?? null,
      device: c.deviceKey ? `${c.deviceKey.slice(0, 8)}…` : null,
      revokedAt: c.revokedAt ?? null,
      status: c.revokedAt ? "revoked" : c.redeemedAt || c.deviceKey ? "redeemed" : "unused",
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
  const count = (s) => keys.filter((k) => k.status === s).length;
  return { keys, stats: { total: keys.length, unused: count("unused"), redeemed: count("redeemed"), revoked: count("revoked") } };
}

function revokeKey({ code }) {
  const k = String(code ?? "").trim().toUpperCase();
  const c = db.codes[k];
  if (!c) throw err(404, "Key nicht gefunden");
  c.revokedAt = c.revokedAt ?? Date.now();
  if (c.deviceKey) {
    const d = db.devices[c.deviceKey];
    if (d?.lifetime?.code === k) {
      d.lifetime = null;
      d.revokedAt = Date.now();
    }
  }
  store.save();
  return { ok: true };
}

function payments() {
  return Object.values(db.quotes)
    .filter((q) => q.status !== "pending" || Date.now() - q.createdAt < DAY)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 200)
    .map((q) => ({ reference: q.reference, asset: q.asset, amount: q.amount, status: q.status, createdAt: q.createdAt, signature: q.signature ?? q.underpaid?.signature ?? null, code: q.code ?? null, late: q.late ?? false }));
}

// ---------------- Admin ----------------

function adminDeviceUnlock({ deviceKey, note }) {
  if (!HEX64.test(deviceKey ?? "")) throw err(400, "Geräte-ID ungültig (64 Hex-Zeichen, steht in der App unter Profil)");
  grantLifetime(deviceKey, { ref: `admin-${Date.now()}`, source: "admin", note: String(note ?? "").slice(0, 80) });
  store.save();
  return { ok: true };
}

/** Admin-Login aus der App: Zugangsdaten prüfen → dieses Gerät dauerhaft freischalten */
async function adminAppUnlock(body) {
  const { username, password, deviceKey } = body;
  if (!HEX64.test(deviceKey ?? "")) throw err(400, "deviceKey ungültig");
  if (!adminConfigured()) throw err(503, "Admin-Login ist auf dem Server nicht eingerichtet.");
  if (!checkAdminCredentials(username, password)) throw err(401, "Benutzername oder Passwort falsch");
  const ref = `admin-${Date.now()}`;
  grantLifetime(deviceKey, { ref, source: "admin", note: "App-Admin-Login" });
  store.save();
  return { licenseToken: lifetimeToken(deviceKey, ref, "admin") };
}

let failedLogins = []; // globale Bremse gegen verteilte Brute-Force-Versuche
function loginThrottled(ip) {
  const now = Date.now();
  failedLogins = failedLogins.filter((t) => now - t < 15 * 60_000);
  return limited(ip, "admin-login", 8, 15 * 60_000) || failedLogins.length > 50;
}

// ---------------- Server ----------------

const page = (name) => readFileSync(join(__dir, "public", name));
const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const SECURITY_HEADERS = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

/** GET /download – neueste Direkt-APK (Pfad per DOWNLOAD_APK_PATH), 404 wenn nicht vorhanden */
function serveApk(req, res) {
  const file = DOWNLOAD_APK_PATH();
  let st;
  try {
    st = statSync(file);
  } catch {
    st = null;
  }
  if (!st?.isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
    return res.end("APK nicht verfügbar.");
  }
  const name = (process.env.DOWNLOAD_APK_NAME || "").trim().replace(/[^A-Za-z0-9._-]/g, "") || "NOX.apk";
  res.writeHead(200, {
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Length": st.size,
    "Content-Disposition": `attachment; filename="${name}"`,
    "Cache-Control": "no-cache",
    "Last-Modified": st.mtime.toUTCString(),
    ...SECURITY_HEADERS,
  });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

export const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  const ip = (req.headers["x-forwarded-for"]?.split(",")[0] ?? req.socket.remoteAddress ?? "?").trim();
  const secure = req.headers["x-forwarded-proto"] === "https" || envFlag(process.env.ADMIN_COOKIE_SECURE);
  const url = new URL(req.url ?? "/", "http://x");
  const path = url.pathname.replace(/\/+$/, "") || "/";
  try {
    if (req.method === "OPTIONS") {
      if (path.startsWith("/admin")) return send(res, 403, { error: "Nicht erlaubt" });
      res.writeHead(204, {
        "Access-Control-Allow-Origin": origin && (ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes("*")) ? origin : "null",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-AI-Key, X-AI-Provider, X-OpenAI-Key",
        "Access-Control-Max-Age": "86400",
      });
      return res.end();
    }
    if (req.method === "GET" && path === "/health") return send(res, 200, { ok: true }, origin);
    if ((req.method === "GET" || req.method === "HEAD") && path === "/download") return serveApk(req, res);
    if (req.method === "GET" && path === "/pay/qrcode.min.js") {
      res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=86400" });
      return res.end(page("qrcode.min.js"));
    }
    if (req.method === "GET" && path === "/pay") {
      res.writeHead(200, HTML_HEADERS);
      return res.end(page("pay.html"));
    }

    // ----- Admin-Bereich (nur gleiche Origin, Cookie-Sitzung, CSRF-Header) -----
    if (path === "/admin" && req.method === "GET") {
      res.writeHead(200, HTML_HEADERS);
      return res.end(page("admin.html"));
    }
    if (path.startsWith("/admin/api/")) {
      if (req.method === "POST" && req.headers["x-nox-admin"] !== "1") return send(res, 403, { error: "CSRF-Header fehlt" });
      if (path === "/admin/api/login" && req.method === "POST") {
        if (loginThrottled(ip)) return send(res, 429, { error: "Zu viele Versuche – 15 Minuten warten" });
        if (!adminConfigured()) return send(res, 503, { error: "Admin nicht eingerichtet (ADMIN_PASSWORD_HASH / ADMIN_SESSION_SECRET fehlen)" });
        const b = await readJson(req, 2_000);
        if (!checkAdminCredentials(b.username, b.password)) {
          failedLogins.push(Date.now());
          return send(res, 401, { error: "Benutzername oder Passwort falsch" });
        }
        return send(res, 200, { ok: true }, undefined, { "Set-Cookie": sessionCookie(createSession(), secure) });
      }
      if (path === "/admin/api/logout" && req.method === "POST") {
        return send(res, 200, { ok: true }, undefined, { "Set-Cookie": clearCookie(secure) });
      }
      if (!verifySession(readCookie(req, "nox_admin"))) return send(res, 401, { error: "Nicht angemeldet" });
      if (path === "/admin/api/me" && req.method === "GET") return send(res, 200, { ok: true, user: process.env.ADMIN_USER || "admin" });
      if (path === "/admin/api/keys" && req.method === "GET") return send(res, 200, listKeys());
      if (path === "/admin/api/keys" && req.method === "POST") return send(res, 200, createKeys(await readJson(req, 2_000)));
      if (path === "/admin/api/keys/revoke" && req.method === "POST") return send(res, 200, revokeKey(await readJson(req, 2_000)));
      if (path === "/admin/api/devices/unlock" && req.method === "POST") return send(res, 200, adminDeviceUnlock(await readJson(req, 2_000)));
      if (path === "/admin/api/payments" && req.method === "GET") return send(res, 200, { payments: payments() });
      return send(res, 404, { error: "Nicht gefunden" });
    }

    // ----- App-/Web-API -----
    if (req.method === "POST" && path === "/v1/trial/register") {
      if (limited(ip, "trial", 30, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await trialRegister(await readJson(req, 4_000)), origin);
    }
    if (req.method === "POST" && path === "/v1/vision/food") {
      if (limited(ip, "vision", 20, 60 * 60_000)) return send(res, 429, { error: "Limit erreicht – später erneut versuchen" }, origin);
      return send(res, 200, await visionFood(await readJson(req, 6_000_000), req.headers), origin);
    }
    if (req.method === "GET" && path === "/v1/pay/price") {
      if (limited(ip, "price", 30, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await payPrice(), origin);
    }
    if (req.method === "POST" && path === "/v1/pay/quote") {
      if (limited(ip, "quote", 10, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await payQuote(await readJson(req, 4_000)), origin);
    }
    if (req.method === "GET" && path === "/v1/pay/status") {
      if (limited(ip, "status", 40, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await payStatus(url.searchParams.get("reference") ?? ""), origin);
    }
    if (req.method === "POST" && path === "/v1/license/redeem") {
      if (limited(ip, "redeem", 10, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await licenseRedeem(await readJson(req, 4_000)), origin);
    }
    if (req.method === "POST" && path === "/v1/admin/unlock") {
      if (loginThrottled(ip)) return send(res, 429, { error: "Zu viele Versuche – 15 Minuten warten" }, origin);
      try {
        return send(res, 200, await adminAppUnlock(await readJson(req, 2_000)), origin);
      } catch (e) {
        if (e.status === 401) failedLogins.push(Date.now());
        throw e;
      }
    }
    return send(res, 404, { error: "Nicht gefunden" }, origin);
  } catch (e) {
    const status = e?.status ?? 500;
    const hk = req.headers["x-ai-key"] ?? req.headers["x-openai-key"];
    // Nie ungefiltert loggen: Stack/Message werden von Keys, Header-Werten und RPC-URL bereinigt
    if (status >= 500) console.error(scrubSecrets(e?.stack ?? e, hk, process.env.OPENAI_API_KEY, process.env.VISION_API_KEY, process.env.SOLANA_RPC_URL));
    return send(res, status, { error: status >= 500 && !e?.status ? "Serverfehler" : scrubSecrets(e.message, hk) }, origin);
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const HOST = process.env.HOST || "127.0.0.1";
  server.listen(PORT, HOST, () => console.log(`NOX server on ${HOST}:${PORT} (Empfänger ${RECEIVER}, Admin ${adminConfigured() ? "aktiv" : "NICHT eingerichtet"})`));
  const stop = () => {
    store.flush();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
