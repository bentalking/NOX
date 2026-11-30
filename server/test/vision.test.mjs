// Foto-Erkennung mit Kunden-Key: Fehler ohne Key, Key nur für den Upstream-Aufruf, nie gespeichert/geloggt
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { setupEnv, startServer } from "./helpers.mjs";

setupEnv();
delete process.env.OPENAI_API_KEY;
process.env.ALLOWED_ORIGINS = " https://a.example , https://b.example/ ";
process.env.SOLANA_RECEIVER = " A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs \n";

// Fake-OpenAI: merkt sich den Authorization-Header; Key "…REJECT…" → 401 mit Echo des Keys (wie OpenAI)
const seenAuth = [];
const upstream = createServer((req, res) => {
  seenAuth.push(req.headers.authorization);
  const key = (req.headers.authorization ?? "").replace("Bearer ", "");
  if (key.includes("REJECT")) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: { message: `Incorrect API key provided: ${key}` } }));
  }
  if (key.includes("CRASH")) {
    res.destroy(); // Netzwerkfehler
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ items: [{ name: "Reis", grams: 150, kcal: 195, protein: 4, carbs: 42, fat: 0.5 }] }) } }] }));
});
await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
const UPSTREAM = `http://127.0.0.1:${upstream.address().port}/v1/chat/completions`;
process.env.VISION_API_URL = UPSTREAM;
process.env.VISION_FORWARD_USER_KEY = "true"; // Mock steht für OpenAI

// alle Konsolen-Ausgaben mitschneiden
const logs = [];
for (const m of ["log", "error", "warn", "info"]) {
  const orig = console[m].bind(console);
  console[m] = (...a) => {
    logs.push(a.map(String).join(" "));
    orig(...a);
  };
}

const { server } = await import("../index.mjs");
const api = await startServer(server);
after(() => {
  server.close();
  upstream.close();
});

const IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const KEY = "sk-proj-TESTkey_1234567890abcdefghijklmnop";
const REJECT = "sk-proj-REJECTkey_1234567890abcdefghij";
const CRASH = "sk-proj-CRASHkey_1234567890abcdefghijk";

test("ohne Key (und ohne OPENAI_API_KEY) → klare Fehlermeldung", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG });
  assert.equal(r.status, 401);
  assert.match(r.body.error, /Kein OpenAI-Key/);
  assert.match(r.body.error, /Profil/);
  assert.equal(seenAuth.length, 0, "ohne Key darf kein Upstream-Aufruf passieren");
});

test("ungültiges Key-Format → 400, kein Upstream-Aufruf", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG }, { "X-OpenAI-Key": "hallo" });
  assert.equal(r.status, 400);
  assert.equal(seenAuth.length, 0);
});

test("Kunden-Key wird nur an OpenAI weitergereicht", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG }, { "X-OpenAI-Key": KEY });
  assert.equal(r.status, 200);
  assert.equal(r.body.items[0].name, "Reis");
  assert.equal(seenAuth.at(-1), `Bearer ${KEY}`);
  assert.ok(!JSON.stringify(r.body).includes(KEY));
});

test("abgelehnter Key: OpenAI-Fehlertext (mit Key) wird NICHT durchgereicht", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG }, { "X-OpenAI-Key": REJECT });
  assert.equal(r.status, 401);
  assert.match(r.body.error, /Key prüfen/);
  assert.ok(!JSON.stringify(r.body).includes(REJECT));
});

test("Netzwerkfehler beim Upstream → 502 ohne Key in Antwort/Log", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG }, { "X-OpenAI-Key": CRASH });
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes(CRASH));
});

test("Keys tauchen weder in Logs noch in der Datenbank auf", async () => {
  await new Promise((r) => setTimeout(r, 400)); // Speicher-Debounce abwarten
  const all = logs.join("\n");
  for (const k of [KEY, REJECT, CRASH]) {
    assert.ok(!all.includes(k), "Key im Log gefunden");
    if (existsSync(process.env.DATA_FILE)) assert.ok(!readFileSync(process.env.DATA_FILE, "utf8").includes(k), "Key in DB gefunden");
  }
});

test("scrubSecrets entfernt Keys aus beliebigem Text", async () => {
  const { scrubSecrets } = await import("../index.mjs");
  assert.equal(scrubSecrets(`x ${KEY} y`), "x sk-[redacted] y");
  assert.equal(scrubSecrets("abc geheim123 def", "geheim123"), "abc [redacted] def");
  assert.equal(scrubSecrets("https://rpc.x/?api-key=abc123456789"), "https://rpc.x/?api-key=[redacted]");
  assert.equal(scrubSecrets("Authorization: Bearer abcdefgh12345"), "Authorization: Bearer [redacted]");
});

test("anderer Vision-Anbieter bekommt NIE den Kunden-Key (nur Server-Key)", async () => {
  delete process.env.VISION_FORWARD_USER_KEY;
  process.env.VISION_API_URL = UPSTREAM.replace("127.0.0.1", "localhost"); // kein api.openai.com
  try {
    const n = seenAuth.length;
    const r = await api.post("/v1/vision/food", { image: IMG }, { "X-OpenAI-Key": KEY });
    assert.equal(r.status, 401, "ohne Server-Key kein Aufruf");
    assert.equal(seenAuth.length, n);
    process.env.VISION_API_KEY = "free-provider-key-123456";
    const r2 = await api.post("/v1/vision/food", { image: IMG }, { "X-OpenAI-Key": KEY });
    assert.equal(r2.status, 200);
    assert.equal(seenAuth.at(-1), "Bearer free-provider-key-123456");
  } finally {
    delete process.env.VISION_API_KEY;
    process.env.VISION_API_URL = UPSTREAM;
    process.env.VISION_FORWARD_USER_KEY = "true";
  }
});

test("ALLOWED_ORIGINS / SOLANA_RECEIVER werden getrimmt", async () => {
  const res = await fetch(api.base + "/v1/pay/price", { method: "OPTIONS", headers: { Origin: "https://b.example" } });
  assert.equal(res.headers.get("access-control-allow-origin"), "https://b.example");
  assert.match(res.headers.get("access-control-allow-headers"), /X-OpenAI-Key/);
  const q = await api.post("/v1/pay/quote", { deviceKey: "a".repeat(64), asset: "SOL" });
  if (q.status === 200) assert.equal(q.body.recipient, "A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs");
});

test("envFlag akzeptiert 1/true/yes/on", async () => {
  const { envFlag } = await import("../index.mjs");
  for (const v of ["1", "true", "TRUE", " yes ", "on"]) assert.equal(envFlag(v), true, v);
  for (const v of ["", "0", "false", undefined, "nein"]) assert.equal(envFlag(v), false, String(v));
});

test("GET /download liefert APK mit Content-Type & Dateiname, 404 ohne Datei", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  process.env.DOWNLOAD_APK_PATH = join(mkdtempSync(join(tmpdir(), "nox-apk-")), "missing.apk");
  let res = await fetch(api.base + "/download");
  assert.equal(res.status, 404);
  writeFileSync(process.env.DOWNLOAD_APK_PATH, Buffer.from("PK\x03\x04fake-apk"));
  process.env.DOWNLOAD_APK_NAME = "NOX-1.2.1.apk";
  res = await fetch(api.base + "/download");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/vnd.android.package-archive");
  assert.equal(res.headers.get("content-disposition"), 'attachment; filename="NOX-1.2.1.apk"');
  assert.equal(Buffer.from(await res.arrayBuffer()).toString(), "PK\x03\x04fake-apk");
  res = await fetch(api.base + "/download", { method: "HEAD" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-length"), String(Buffer.byteLength("PK\x03\x04fake-apk")));
});
