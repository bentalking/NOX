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

// Fake-Anbieter: merkt sich Pfad + Authorization-Header + Body; Key "…REJECT…" → 401 mit Echo des Keys
const seenAuth = [];
const seen = [];
const upstream = createServer(async (req, res) => {
  seenAuth.push(req.headers.authorization);
  let raw = "";
  for await (const ch of req) raw += ch;
  const body = JSON.parse(raw || "{}");
  seen.push({ path: req.url, auth: req.headers.authorization, body });
  const key = (req.headers.authorization ?? "").replace("Bearer ", "");
  if (key.includes("REJECT")) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: { message: `Incorrect API key provided: ${key}` } }));
  }
  if (key.includes("CRASH")) {
    res.destroy(); // Netzwerkfehler
    return;
  }
  if (key.includes("NOJSON") && body.response_format) {
    res.writeHead(400, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: { message: "response_format not supported" } }));
  }
  const json = JSON.stringify({ items: [{ name: "Reis", grams: 150, kcal: 195, protein: 4, carbs: 42, fat: 0.5 }] });
  const content = key.includes("THINK") ? `<think>Ich sehe {"name":"falsch"} …</think>\n\`\`\`json\n${json}\n\`\`\`` : json;
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
});
await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
const MOCK = `http://127.0.0.1:${upstream.address().port}`;
const UPSTREAM = `${MOCK}/server/chat/completions`;
process.env.VISION_API_URL = UPSTREAM;
// Allowlist-URLs der Anbieter auf den Mock umbiegen (nur per Server-Env möglich)
process.env.OPENAI_API_URL = `${MOCK}/openai/chat/completions`;
process.env.GROQ_API_URL = `${MOCK}/groq/chat/completions`;
process.env.OPENROUTER_API_URL = `${MOCK}/openrouter/chat/completions`;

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

test("ohne Key (und ohne Server-Key) → klare Fehlermeldung", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG });
  assert.equal(r.status, 401);
  assert.match(r.body.error, /Kein KI-Key/);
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
  for (const k of [KEY, REJECT, CRASH, "gsk_TESTgroqkey_1234567890abcdefghijklmnop"]) {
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

const GSK = "gsk_TESTgroqkey_1234567890abcdefghijklmnop";
const OR = "sk-or-v1-TESTopenrouter1234567890abcdefgh";

test("ohne Key: neutrale Meldung mit Hinweis auf kostenloses Groq", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG });
  assert.match(r.body.error, /Kein KI-Key/);
  assert.match(r.body.error, /Groq/);
});

test("Kunden-Key geht nur an den zugehörigen Anbieter (Allowlist), nie an VISION_API_URL", async () => {
  process.env.VISION_API_KEY = "server-provider-key-123456";
  try {
    seen.length = 0;
    let r = await api.post("/v1/vision/food", { image: IMG }, { "X-AI-Key": GSK });
    assert.equal(r.status, 200);
    assert.equal(seen.at(-1).path, "/groq/chat/completions");
    assert.equal(seen.at(-1).auth, `Bearer ${GSK}`);
    assert.equal(seen.at(-1).body.model, "qwen/qwen3.8-27b");
    assert.equal(seen.at(-1).body.reasoning_effort, "none");
    r = await api.post("/v1/vision/food", { image: IMG }, { "X-AI-Key": OR });
    assert.equal(seen.at(-1).path, "/openrouter/chat/completions");
    assert.equal(seen.at(-1).body.model, "google/gemma-4-31b-it:free");
    r = await api.post("/v1/vision/food", { image: IMG, model: "meta/llama-vision:free" }, { "X-AI-Key": GSK, "X-AI-Provider": "openrouter" });
    assert.equal(seen.at(-1).path, "/openrouter/chat/completions");
    assert.equal(seen.at(-1).body.model, "meta/llama-vision:free");
    r = await api.post("/v1/vision/food", { image: IMG }, { "X-OpenAI-Key": KEY }); // alter Header weiter ok
    assert.equal(seen.at(-1).path, "/openai/chat/completions");
    assert.ok(!seen.some((c) => c.path === "/server/chat/completions"), "Kunden-Key darf nie an VISION_API_URL");
    r = await api.post("/v1/vision/food", { image: IMG }, { "X-AI-Key": GSK, "X-AI-Provider": "evil.example" });
    assert.equal(r.status, 400);
    r = await api.post("/v1/vision/food", { image: IMG, model: "bad model;rm" }, { "X-AI-Key": GSK });
    assert.equal(r.status, 400);
    // ohne Kunden-Key: Server-Konfiguration (VISION_API_URL + VISION_API_KEY)
    r = await api.post("/v1/vision/food", { image: IMG });
    assert.equal(r.status, 200);
    assert.equal(seen.at(-1).path, "/server/chat/completions");
    assert.equal(seen.at(-1).auth, "Bearer server-provider-key-123456");
  } finally {
    delete process.env.VISION_API_KEY;
  }
});

test("Thinking-Ausgabe (<think> + ```json) wird korrekt gelesen", async () => {
  const r = await api.post("/v1/vision/food", { image: IMG }, { "X-AI-Key": "gsk_THINKkey_1234567890abcdefghijklmn" });
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 1);
  assert.equal(r.body.items[0].name, "Reis");
});

test("JSON-Modus nicht unterstützt (400) → einmal ohne response_format wiederholen", async () => {
  seen.length = 0;
  const r = await api.post("/v1/vision/food", { image: IMG }, { "X-AI-Key": "gsk_NOJSONkey_1234567890abcdefghijklm" });
  assert.equal(r.status, 200);
  assert.equal(seen.length, 2);
  assert.ok(seen[0].body.response_format && !seen[1].body.response_format);
  assert.equal(seen[1].body.reasoning_effort, undefined);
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
