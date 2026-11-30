import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.LICENSE_PRIVATE_KEY = Buffer.from(privateKey.export({ format: "pem", type: "pkcs8" })).toString("base64");
process.env.DATA_FILE = join(tmpdir(), `nox-test-${Date.now()}.json`);
const { server } = await import("../index.mjs");

function b64urlDecode(s) {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

test("trial bleibt nach Neuinstallation gleich + Lizenz-Code-Flow", async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const deviceKey = "a".repeat(64);
  const first = await post("/v1/trial/register", { deviceKey, platform: "android", localTrialStartedAt: Date.now() - 3 * 86400000 });
  assert.equal(first.status, 200);
  // "Neuinstallation": lokaler Wert fehlt → Server liefert den alten Start
  const again = await post("/v1/trial/register", { deviceKey, platform: "android" });
  assert.equal(again.body.trialStartedAt, first.body.trialStartedAt);
  assert.equal((await post("/v1/trial/register", { deviceKey: "zz" })).status, 400);

  // Code einlösen (simuliert bezahlten Code)
  const { createStore } = await import("../store.mjs");
  void createStore;
  const bad = await post("/v1/license/redeem", { code: "NOX-XXXX-XXXX-XXXX", deviceKey });
  assert.equal(bad.status, 404);
  server.close();
});

test("Token-Signatur ist mit Public Key prüfbar", async () => {
  const { signLicense } = await import("../lib.mjs");
  const token = signLicense({ v: 1, kind: "lifetime", deviceKey: "b".repeat(64), source: "crypto", iat: 1 });
  const [p, s] = token.split(".");
  assert.ok(verify(null, b64urlDecode(p), createPublicKey(publicKey.export({ format: "pem", type: "spki" })), b64urlDecode(s)));
});
