// Prüft die Zahlungslogik gegen ECHTE, historische Solana-Mainnet-Transaktionen (nur lesend).
// Läuft nur mit NOX_LIVE_TEST=1 (npm run test:live), weil Netzwerk nötig ist.
// Optional: SOLANA_RPC_URL für einen eigenen RPC.
import { test } from "node:test";
import assert from "node:assert/strict";
import { USDC_MINT, checkTransaction, findPayment, rpc } from "../solana.mjs";

const live = process.env.NOX_LIVE_TEST === "1";
const WALLET = process.env.SOLANA_RECEIVER || "A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs";
const getTx = (sig) => rpc("getTransaction", [sig, { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 0 }]);
const keysOf = (tx) => tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));

/** unabhängige Berechnung des USDC-Zuwachses pro Owner (zum Gegenprüfen) */
function usdcDeltas(tx) {
  const m = new Map();
  for (const b of tx.meta.preTokenBalances ?? []) if (b.mint === USDC_MINT) m.set(b.owner, (m.get(b.owner) ?? 0n) - BigInt(b.uiTokenAmount.amount));
  for (const b of tx.meta.postTokenBalances ?? []) if (b.mint === USDC_MINT) m.set(b.owner, (m.get(b.owner) ?? 0n) + BigInt(b.uiTokenAmount.amount));
  return [...m].filter(([, v]) => v > 0n);
}

test("USDC: echte Mainnet-Überweisung wird korrekt erkannt bzw. abgelehnt", { skip: !live, timeout: 120_000 }, async () => {
  const sigs = await rpc("getSignaturesForAddress", [USDC_MINT, { limit: 25, commitment: "finalized" }]);
  let found = null;
  for (const s of sigs) {
    if (s.err) continue;
    const tx = await getTx(s.signature);
    if (!tx || tx.meta.err) continue;
    const d = usdcDeltas(tx);
    if (d.length) {
      found = { sig: s.signature, tx, owner: d[0][0], base: d[0][1] };
      break;
    }
  }
  assert.ok(found, "keine USDC-Überweisung in den letzten 25 Transaktionen gefunden");
  const ref = keysOf(found.tx)[0]; // beliebiges in der Tx enthaltenes Konto als "reference"
  const q = { reference: ref, recipient: found.owner, asset: "USDC", amountBase: found.base.toString() };
  console.log(`  USDC-Tx ${found.sig} → ${found.owner}: ${found.base} Basiseinheiten`);
  assert.equal(checkTransaction(found.tx, q).ok, true, "exakter Betrag");
  assert.equal(checkTransaction(found.tx, { ...q, amountBase: (found.base + 1n).toString() }).reason, "underpaid");
  assert.equal(checkTransaction(found.tx, { ...q, mint: "So11111111111111111111111111111111111111112" }).ok, false, "falscher Mint");
  assert.equal(checkTransaction(found.tx, { ...q, recipient: WALLET === found.owner ? "11111111111111111111111111111111" : WALLET }).ok, false, "falscher Empfänger");
  assert.equal(checkTransaction(found.tx, { ...q, reference: "Ref1111111111111111111111111111111111111111" }).reason, "reference_missing");
  assert.equal(checkTransaction(found.tx, { ...q, notBefore: Date.now() + 3_600_000 }).reason, "too_old");
});

test("Empfänger-Wallet: findPayment findet einen echten historischen Zahlungseingang (SOL oder USDC)", { skip: !live, timeout: 120_000 }, async () => {
  const sigs = await rpc("getSignaturesForAddress", [WALLET, { limit: 20, commitment: "finalized" }]);
  let hit = null;
  for (const s of sigs) {
    if (s.err) continue;
    const tx = await getTx(s.signature);
    if (!tx || tx.meta.err) continue;
    const i = keysOf(tx).indexOf(WALLET);
    const solDelta = i >= 0 ? BigInt(tx.meta.postBalances[i]) - BigInt(tx.meta.preBalances[i]) : 0n;
    const usdc = usdcDeltas(tx).find(([o]) => o === WALLET)?.[1] ?? 0n;
    if (usdc > 0n) hit = { sig: s.signature, asset: "USDC", base: usdc, blockTime: tx.blockTime };
    else if (solDelta > 0n) hit = { sig: s.signature, asset: "SOL", base: solDelta, blockTime: tx.blockTime };
    if (hit) break;
  }
  if (!hit) return test.skip?.("kein Zahlungseingang auf der Wallet vorhanden");
  console.log(`  Wallet-Eingang ${hit.sig}: ${hit.base} ${hit.asset}-Basiseinheiten`);
  // Wallet selbst als reference → findPayment muss genau diese Transaktion liefern
  const q = { reference: WALLET, recipient: WALLET, asset: hit.asset, amountBase: hit.base.toString(), createdAt: hit.blockTime * 1000 };
  const r = await findPayment(q);
  assert.equal(r.signature, hit.sig);
  // bereits verwendete Signatur wird übersprungen
  const r2 = await findPayment(q, { isSignatureUsed: (s) => s === hit.sig });
  assert.notEqual(r2.signature, hit.sig);
  // Betrag + 1 → nicht bestätigt
  const r3 = await findPayment({ ...q, amountBase: (hit.base + 1n).toString() });
  assert.notEqual(r3.signature, hit.sig);
});
