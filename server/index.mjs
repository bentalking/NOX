/**
 * NOX Backend (Node ≥20, keine Abhängigkeiten).
 *
 *  POST /v1/trial/register   Trial an Geräte-Schlüssel binden (Neuinstallation setzt nicht zurück)
 *  POST /v1/vision/food      Foto → Lebensmittel (KI-Key bleibt auf dem Server)
 *  POST /v1/pay/quote        Solana-Pay-Angebot (SOL oder USDC) über 5 €
 *  GET  /v1/pay/status       Zahlung on-chain prüfen → Lizenz-Code/-Token
 *  POST /v1/license/redeem   Lizenz-Code an Gerät binden → signiertes Token
 *  GET  /pay                 Web-Bezahlseite (für Käufe außerhalb der Stores)
 *  GET  /health
 *
 * Konfiguration über Umgebungsvariablen – siehe .env.example
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ceilDecimals, newLicenseCode, newReference, signLicense } from "./lib.mjs";
import { eurPrice, findPayment } from "./solana.mjs";
import { createStore } from "./store.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const RECEIVER = process.env.SOLANA_RECEIVER || "A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const PRICE_EUR = Number(process.env.PRICE_EUR || 5);
const TRIAL_DAYS = Number(process.env.TRIAL_DAYS || 14);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "capacitor://localhost,https://localhost,http://localhost").split(",");
const store = createStore(process.env.DATA_FILE || join(__dir, "data", "db.json"));
const db = store.db;

const HEX64 = /^[0-9a-f]{64}$/;
const DAY = 86_400_000;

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

function send(res, status, body, origin) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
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
    if (size > maxBytes) throw Object.assign(new Error("Anfrage zu groß"), { status: 413 });
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw Object.assign(new Error("Ungültiges JSON"), { status: 400 });
  }
}

function lifetimeToken(deviceKey, ref) {
  return signLicense({ v: 1, kind: "lifetime", deviceKey, source: "crypto", iat: Date.now(), ref });
}

// ---------------- Handlers ----------------

async function trialRegister(body) {
  const { deviceKey, platform, localTrialStartedAt } = body;
  if (!HEX64.test(deviceKey ?? "")) throw Object.assign(new Error("deviceKey ungültig"), { status: 400 });
  // TODO (empfohlen): Play Integrity Token (Android) bzw. App Attest (iOS) hier serverseitig prüfen,
  // damit gefälschte deviceKeys keine neue Trial erzeugen. Siehe README.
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
    licenseToken: d.lifetime ? lifetimeToken(deviceKey, d.lifetime.ref) : undefined,
  };
}

const VISION_PROMPT = `Du analysierst ein Foto einer Mahlzeit für eine deutsche Fitness-App.
Antworte NUR mit einem JSON-Objekt {"items":[...]} ohne Markdown.
Jedes Item: {"name": string (kurzer deutscher Name), "grams": number (geschätzte Portion), "kcal": number, "protein": number, "carbs": number, "fat": number} – Werte für die geschätzte Portion.
Mehrere Lebensmittel getrennt auflisten. Wenn kein Essen erkennbar ist: {"items":[]}.`;

async function visionFood(body) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw Object.assign(new Error("Foto-Erkennung ist auf dem Server nicht konfiguriert."), { status: 503 });
  const image = String(body.image ?? "");
  if (!image.startsWith("data:image/")) throw Object.assign(new Error("Bild fehlt"), { status: 400 });
  const res = await fetch(process.env.VISION_API_URL || "https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: process.env.VISION_MODEL || "gpt-4o-mini",
      temperature: 0.2,
      max_tokens: 700,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: VISION_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "Welche Lebensmittel und wie viel Gramm?" },
            { type: "image_url", image_url: { url: image, detail: "low" } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw Object.assign(new Error(`KI-Dienst Fehler ${res.status}`), { status: 502 });
  const data = await res.json();
  let parsed = {};
  try {
    parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  } catch {
    /* leer */
  }
  const items = (Array.isArray(parsed.items) ? parsed.items : [])
    .map((i) => ({
      name: String(i.name ?? "").slice(0, 60),
      grams: Math.max(0, Number(i.grams) || 0),
      kcal: Math.max(0, Number(i.kcal) || 0),
      protein: Math.max(0, Number(i.protein) || 0),
      carbs: Math.max(0, Number(i.carbs) || 0),
      fat: Math.max(0, Number(i.fat) || 0),
    }))
    .filter((i) => i.name);
  return { items };
}

async function payQuote(body) {
  const asset = body.asset === "SOL" ? "SOL" : body.asset === "USDC" ? "USDC" : null;
  if (!asset) throw Object.assign(new Error("Nur SOL oder USDC (Solana) möglich"), { status: 400 });
  const deviceKey = HEX64.test(body.deviceKey ?? "") ? body.deviceKey : null;
  const price = await eurPrice(asset);
  const amount = asset === "SOL" ? ceilDecimals(PRICE_EUR / price, 5) : ceilDecimals(PRICE_EUR / price, 2);
  const reference = newReference();
  const now = Date.now();
  const q = { reference, asset, amount, deviceKey, createdAt: now, expiresAt: now + 30 * 60_000, status: "pending" };
  db.quotes[reference] = q;
  store.save();
  const params = new URLSearchParams({ amount: String(amount), reference, label: "NOX", message: "NOX Lifetime Freischaltung" });
  if (asset === "USDC") params.set("spl-token", USDC_MINT);
  return {
    reference,
    recipient: RECEIVER,
    amount: String(amount),
    asset,
    splToken: asset === "USDC" ? USDC_MINT : undefined,
    expiresAt: q.expiresAt,
    eur: PRICE_EUR,
    solanaPayUrl: `solana:${RECEIVER}?${params.toString()}`,
  };
}

async function payStatus(reference) {
  const q = db.quotes[reference];
  if (!q) throw Object.assign(new Error("Unbekannte Zahlung"), { status: 404 });
  if (q.status === "pending") {
    // Nachzügler bis 24 h nach Ablauf akzeptieren (Netzwerk-Verzögerung)
    if (Date.now() > q.expiresAt + DAY) return { status: "expired" };
    const signature = await findPayment({ reference, recipient: RECEIVER, amount: q.amount, asset: q.asset, mint: USDC_MINT });
    if (signature) {
      q.status = "confirmed";
      q.signature = signature;
      q.code = newLicenseCode();
      db.codes[q.code] = { reference, createdAt: Date.now(), deviceKey: q.deviceKey ?? null };
      if (q.deviceKey) {
        const d = (db.devices[q.deviceKey] ??= { firstSeen: Date.now(), platform: "unknown" });
        d.lifetime = { ref: reference, at: Date.now() };
      }
      store.save();
    }
  }
  if (q.status !== "confirmed") return { status: q.status };
  return {
    status: "confirmed",
    licenseCode: q.code,
    licenseToken: q.deviceKey ? lifetimeToken(q.deviceKey, reference) : undefined,
  };
}

async function licenseRedeem(body) {
  const code = String(body.code ?? "").trim().toUpperCase();
  const deviceKey = body.deviceKey;
  if (!HEX64.test(deviceKey ?? "")) throw Object.assign(new Error("deviceKey ungültig"), { status: 400 });
  const c = db.codes[code];
  if (!c) throw Object.assign(new Error("Code ungültig"), { status: 404 });
  if (c.deviceKey && c.deviceKey !== deviceKey) {
    throw Object.assign(new Error("Code wurde bereits auf einem anderen Gerät eingelöst. Support kontaktieren."), { status: 409 });
  }
  c.deviceKey = deviceKey;
  c.redeemedAt = c.redeemedAt ?? Date.now();
  const d = (db.devices[deviceKey] ??= { firstSeen: Date.now(), platform: "unknown" });
  d.lifetime = { ref: c.reference, at: Date.now() };
  store.save();
  return { licenseToken: lifetimeToken(deviceKey, c.reference) };
}

// ---------------- Server ----------------

const payPage = () => readFileSync(join(__dir, "public", "pay.html"));

export const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  const ip = (req.headers["x-forwarded-for"]?.split(",")[0] ?? req.socket.remoteAddress ?? "?").trim();
  const url = new URL(req.url ?? "/", "http://x");
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": origin ?? "*",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      });
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true }, origin);
    if (req.method === "GET" && (url.pathname === "/pay" || url.pathname === "/pay/")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(payPage());
    }
    if (req.method === "POST" && url.pathname === "/v1/trial/register") {
      if (limited(ip, "trial", 30, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await trialRegister(await readJson(req, 4_000)), origin);
    }
    if (req.method === "POST" && url.pathname === "/v1/vision/food") {
      if (limited(ip, "vision", 20, 60 * 60_000)) return send(res, 429, { error: "Limit erreicht – später erneut versuchen" }, origin);
      return send(res, 200, await visionFood(await readJson(req, 6_000_000)), origin);
    }
    if (req.method === "POST" && url.pathname === "/v1/pay/quote") {
      if (limited(ip, "quote", 10, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await payQuote(await readJson(req, 4_000)), origin);
    }
    if (req.method === "GET" && url.pathname === "/v1/pay/status") {
      if (limited(ip, "status", 40, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await payStatus(url.searchParams.get("reference") ?? ""), origin);
    }
    if (req.method === "POST" && url.pathname === "/v1/license/redeem") {
      if (limited(ip, "redeem", 10, 60_000)) return send(res, 429, { error: "Zu viele Anfragen" }, origin);
      return send(res, 200, await licenseRedeem(await readJson(req, 4_000)), origin);
    }
    return send(res, 404, { error: "Nicht gefunden" }, origin);
  } catch (e) {
    const status = e?.status ?? 500;
    if (status >= 500) console.error(e);
    return send(res, status, { error: status >= 500 && !e?.status ? "Serverfehler" : e.message }, origin);
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => console.log(`NOX server on :${PORT} (Empfänger ${RECEIVER})`));
  process.on("SIGTERM", () => {
    store.flush();
    process.exit(0);
  });
}
