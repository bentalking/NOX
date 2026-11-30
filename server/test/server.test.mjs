// End-to-End über HTTP (Server echt, Solana-RPC & Kurs gemockt)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { decodeToken, mockRpc, setupEnv, solTx, startServer, usdcTx } from "./helpers.mjs";
import { hashPassword } from "../admin-auth.mjs";

setupEnv();
const ADMIN_PW = "test-Passwort-0123456789";
process.env.ADMIN_USER = "albert";
process.env.ADMIN_PASSWORD_HASH = hashPassword(ADMIN_PW);
process.env.ADMIN_SESSION_SECRET = "x".repeat(40);

const { server, deps, _db } = await import("../index.mjs");
const { findPayment } = await import("../solana.mjs");
const api = await startServer(server);
after(() => server.close());

deps.eurPrice = async (asset) => (asset === "SOL" ? 140 : 0.92); // 5 € = 0.03572 SOL bzw. 5.44 USDC
const chain = {}; // reference → [{signature, tx}]
deps.findPayment = (q, opts) => findPayment(q, { ...opts, rpcFn: mockRpc(chain) });

const devA = "a".repeat(64);
const devB = "b".repeat(64);

test("Trial bleibt nach Neuinstallation gleich", async () => {
  const first = await api.post("/v1/trial/register", { deviceKey: devA, platform: "android", localTrialStartedAt: Date.now() - 3 * 86400000 });
  assert.equal(first.status, 200);
  const again = await api.post("/v1/trial/register", { deviceKey: devA, platform: "android" });
  assert.equal(again.body.trialStartedAt, first.body.trialStartedAt);
  assert.equal((await api.post("/v1/trial/register", { deviceKey: "zz" })).status, 400);
});

test("Live-Preis-Endpunkt", async () => {
  const p = await api.get("/v1/pay/price");
  assert.equal(p.body.SOL, "0.03572");
  assert.equal(p.body.USDC, "5.44");
});

test("SOL-Zahlung: eindeutige Reference, pending → confirmed → Gerät automatisch freigeschaltet", async () => {
  const q1 = (await api.post("/v1/pay/quote", { asset: "SOL", deviceKey: devB })).body;
  const q2 = (await api.post("/v1/pay/quote", { asset: "SOL", deviceKey: devB })).body;
  assert.notEqual(q1.reference, q2.reference);
  assert.equal(q1.amount, "0.03572");
  assert.match(q1.solanaPayUrl, new RegExp(`^solana:${q1.recipient}\\?amount=0\\.03572&reference=${q1.reference}&`));
  assert.equal((await api.get(`/v1/pay/status?reference=${q1.reference}`)).body.status, "pending");

  chain[q1.reference] = [{ signature: "sigSol1", tx: solTx({ reference: q1.reference, lamports: 35_720_000 }) }];
  const st = (await api.get(`/v1/pay/status?reference=${q1.reference}`)).body;
  assert.equal(st.status, "confirmed");
  assert.match(st.licenseCode, /^NOX-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const tok = decodeToken(st.licenseToken);
  assert.equal(tok.deviceKey, devB);
  assert.equal(tok.kind, "lifetime");
  // Neustart der App → Server liefert die Freischaltung erneut
  const reg = await api.post("/v1/trial/register", { deviceKey: devB });
  assert.ok(decodeToken(reg.body.licenseToken));
});

test("Gleiche Transaktion kann kein zweites Angebot bezahlen", async () => {
  const q = (await api.post("/v1/pay/quote", { asset: "SOL" })).body;
  // Angreifer verweist auf die bereits verwendete Signatur (z. B. Transaktion mit mehreren References)
  chain[q.reference] = [{ signature: "sigSol1", tx: solTx({ reference: q.reference, lamports: 35_720_000 }) }];
  assert.equal((await api.get(`/v1/pay/status?reference=${q.reference}`)).body.status, "pending");
});

test("Unterzahlung wird erkannt und NICHT freigeschaltet", async () => {
  const q = (await api.post("/v1/pay/quote", { asset: "USDC" })).body;
  chain[q.reference] = [{ signature: "sigUsdcSmall", tx: usdcTx({ reference: q.reference, base: 5_000_000n }) }];
  const st = (await api.get(`/v1/pay/status?reference=${q.reference}`)).body;
  assert.equal(st.status, "underpaid");
  assert.equal(st.licenseCode, undefined);
  // Nachzahlung in voller Höhe in einer neuen Transaktion → bestätigt
  chain[q.reference].push({ signature: "sigUsdcFull", tx: usdcTx({ reference: q.reference, base: 5_440_000n }) });
  assert.equal((await api.get(`/v1/pay/status?reference=${q.reference}`)).body.status, "confirmed");
});

test("Verspätete Zahlung nach Angebotsablauf wird innerhalb der Kulanzfrist akzeptiert, danach 'expired'", async () => {
  const q = (await api.post("/v1/pay/quote", { asset: "USDC" })).body;
  _db.quotes[q.reference].expiresAt = Date.now() - 2 * 86400000; // vor 2 Tagen abgelaufen
  chain[q.reference] = [{ signature: "sigLate", tx: usdcTx({ reference: q.reference, base: 5_440_000n }) }];
  assert.equal((await api.get(`/v1/pay/status?reference=${q.reference}`)).body.status, "confirmed");
  assert.equal(_db.quotes[q.reference].late, true);

  const old = (await api.post("/v1/pay/quote", { asset: "USDC" })).body;
  _db.quotes[old.reference].expiresAt = Date.now() - 8 * 86400000;
  assert.equal((await api.get(`/v1/pay/status?reference=${old.reference}`)).body.status, "expired");
});

test("RPC-Ausfall → 'pending' mit retry statt Fehler", async () => {
  const q = (await api.post("/v1/pay/quote", { asset: "SOL" })).body;
  const prev = deps.findPayment;
  deps.findPayment = async () => {
    throw new Error("RPC down");
  };
  const st = (await api.get(`/v1/pay/status?reference=${q.reference}`)).body;
  deps.findPayment = prev;
  assert.deepEqual([st.status, st.retry], ["pending", true]);
});

// ---------------- Admin ----------------

async function adminLogin() {
  const r = await api.post("/admin/api/login", { username: "Albert", password: ADMIN_PW }, { "X-NOX-Admin": "1" });
  assert.equal(r.status, 200);
  const cookie = r.headers.get("set-cookie").split(";")[0];
  assert.match(r.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  return { "X-NOX-Admin": "1", Cookie: cookie };
}

test("Admin-Login: falsches Passwort, fehlender CSRF-Header, ohne Sitzung → abgelehnt", async () => {
  assert.equal((await api.post("/admin/api/login", { username: "albert", password: "falsch" }, { "X-NOX-Admin": "1" })).status, 401);
  assert.equal((await api.post("/admin/api/login", { username: "albert", password: ADMIN_PW })).status, 403);
  assert.equal((await api.get("/admin/api/keys")).status, 401);
  assert.equal((await api.get("/admin/api/keys", { Cookie: "nox_admin=gefälscht.abc" })).status, 401);
  const page = await fetch(api.base + "/admin");
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
});

test("Key-Generator: erzeugen, einlösen (einmalig), auflisten, deaktivieren", async () => {
  const h = await adminLogin();
  const gen = (await api.post("/admin/api/keys", { count: 3, note: "TikTok Dez" }, h)).body;
  assert.equal(gen.codes.length, 3);
  assert.equal(new Set(gen.codes).size, 3);
  const [k1, k2] = gen.codes;
  const devC = "c".repeat(64);
  const devD = "d".repeat(64);

  const r1 = await api.post("/v1/license/redeem", { code: k1.toLowerCase(), deviceKey: devC });
  assert.equal(r1.status, 200);
  assert.equal(decodeToken(r1.body.licenseToken).source, "giveaway");
  assert.equal((await api.post("/v1/license/redeem", { code: k1, deviceKey: devC })).status, 200); // gleiches Gerät: ok (Neuinstallation)
  assert.equal((await api.post("/v1/license/redeem", { code: k1, deviceKey: devD })).status, 409); // anderes Gerät: nein

  const list = (await api.get("/admin/api/keys", h)).body;
  const row = list.keys.find((k) => k.code === k1);
  assert.equal(row.status, "redeemed");
  assert.equal(row.note, "TikTok Dez");
  assert.equal(list.keys.find((k) => k.code === k2).status, "unused");

  assert.equal((await api.post("/admin/api/keys/revoke", { code: k1 }, h)).status, 200);
  const reg = (await api.post("/v1/trial/register", { deviceKey: devC })).body;
  assert.equal(reg.licenseToken, undefined);
  assert.equal(reg.licenseRevoked, true);
  assert.equal((await api.post("/admin/api/keys/revoke", { code: k2 }, h)).status, 200);
  assert.equal((await api.post("/v1/license/redeem", { code: k2, deviceKey: devD })).status, 410);
  assert.equal((await api.post("/admin/api/keys", { count: 501 }, h)).status, 400);
});

test("Admin-Login in der App schaltet das Gerät dauerhaft frei", async () => {
  const devE = "e".repeat(64);
  assert.equal((await api.post("/v1/admin/unlock", { username: "albert", password: "nope", deviceKey: devE })).status, 401);
  const ok = await api.post("/v1/admin/unlock", { username: "albert", password: ADMIN_PW, deviceKey: devE });
  assert.equal(ok.status, 200);
  assert.equal(decodeToken(ok.body.licenseToken).source, "admin");
  const reg = (await api.post("/v1/trial/register", { deviceKey: devE })).body;
  assert.equal(decodeToken(reg.licenseToken).source, "admin");
});

test("Bezahlseite & QR-Skript werden ausgeliefert", async () => {
  const html = await (await fetch(api.base + "/pay")).text();
  assert.match(html, /Key kopieren/);
  assert.doesNotMatch(html, /Phantom/);
  const js = await fetch(api.base + "/pay/qrcode.min.js");
  assert.equal(js.status, 200);
});
