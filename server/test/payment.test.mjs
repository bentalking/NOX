// Zahlungsprüfung mit gemocktem Solana-RPC
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTransaction, findPayment, toBaseUnits } from "../solana.mjs";
import { RECIPIENT, USDC, mockRpc, solTx, usdcTx } from "./helpers.mjs";

const REF = "Ref1111111111111111111111111111111111111111";
const now = Date.now();

test("toBaseUnits rechnet ohne Float-Fehler", () => {
  assert.equal(toBaseUnits("0.03571", 9), 35_710_000n);
  assert.equal(toBaseUnits("5.43", 6), 5_430_000n);
  assert.equal(toBaseUnits("5", 6), 5_000_000n);
  assert.equal(toBaseUnits("0.1", 9) + toBaseUnits("0.2", 9), toBaseUnits("0.3", 9));
  assert.throws(() => toBaseUnits("1e-5", 9));
});

test("SOL: exakter Betrag, Überzahlung ok; Unterzahlung / falscher Empfänger / ohne Reference / Fehler / zu alt abgelehnt", () => {
  const q = { reference: REF, recipient: RECIPIENT, asset: "SOL", amountBase: "35710000", notBefore: now };
  assert.equal(checkTransaction(solTx({ reference: REF, lamports: 35_710_000 }), q).ok, true);
  assert.equal(checkTransaction(solTx({ reference: REF, lamports: 40_000_000 }), q).ok, true);
  const under = checkTransaction(solTx({ reference: REF, lamports: 35_709_999 }), q);
  assert.deepEqual([under.ok, under.reason], [false, "underpaid"]);
  assert.equal(checkTransaction(solTx({ reference: REF, lamports: 35_710_000, recipient: "Other111111111111111111111111111111111111111" }), q).reason, "recipient_missing");
  assert.equal(checkTransaction(solTx({ reference: "Wrong11111111111111111111111111111111111111", lamports: 35_710_000 }), q).reason, "reference_missing");
  assert.equal(checkTransaction(solTx({ reference: REF, lamports: 35_710_000, err: { InstructionError: [0, "x"] } }), q).reason, "tx_failed");
  assert.equal(checkTransaction(solTx({ reference: REF, lamports: 35_710_000, blockTime: Math.floor((now - 3_600_000) / 1000) }), q).reason, "too_old");
  assert.equal(checkTransaction(null, q).reason, "not_found");
});

test("USDC: nur echter USDC-Mint an Empfänger zählt; neues Token-Konto (ATA) ok; Unterzahlung abgelehnt", () => {
  const q = { reference: REF, recipient: RECIPIENT, asset: "USDC", amountBase: "5430000", notBefore: now };
  assert.equal(checkTransaction(usdcTx({ reference: REF, base: 5_430_000n }), q).ok, true);
  assert.equal(checkTransaction(usdcTx({ reference: REF, base: 5_430_000n, createAta: true }), q).ok, true);
  assert.equal(checkTransaction(usdcTx({ reference: REF, base: 5_429_999n }), q).reason, "underpaid");
  // gefälschter Token mit gleichem Betrag
  assert.equal(checkTransaction(usdcTx({ reference: REF, base: 5_430_000n, mint: "FakeMint111111111111111111111111111111111111" }), q).reason, "recipient_missing");
  // USDC an jemand anderen
  assert.equal(checkTransaction(usdcTx({ reference: REF, base: 5_430_000n, owner: "Other111111111111111111111111111111111111111" }), q).reason, "recipient_missing");
  // SOL-Transaktion zählt nicht als USDC
  assert.notEqual(checkTransaction(solTx({ reference: REF, lamports: 5_430_000 }), q).ok, true);
  assert.equal(USDC, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
});

test("findPayment: nutzt 'finalized', überspringt fehlgeschlagene & bereits verwendete Signaturen, meldet Unterzahlung", async () => {
  const calls = [];
  const rpcFn = mockRpc(
    {
      [REF]: [
        { signature: "sigFailed", err: { x: 1 }, tx: solTx({ reference: REF, lamports: 35_710_000 }) },
        { signature: "sigUsed", tx: solTx({ reference: REF, lamports: 35_710_000 }) },
        { signature: "sigSmall", tx: solTx({ reference: REF, lamports: 1_000 }) },
        { signature: "sigGood", tx: solTx({ reference: REF, lamports: 35_710_000 }) },
      ],
    },
    calls,
  );
  const q = { reference: REF, recipient: RECIPIENT, asset: "SOL", amountBase: "35710000", createdAt: now };
  const r = await findPayment(q, { rpcFn, isSignatureUsed: (s) => s === "sigUsed" });
  assert.equal(r.signature, "sigGood");
  assert.ok(calls.every((c) => c.params[1].commitment === "finalized"));
  assert.ok(!calls.some((c) => c.method === "getTransaction" && (c.params[0] === "sigFailed" || c.params[0] === "sigUsed")));

  const only = mockRpc({ [REF]: [{ signature: "sigSmall", tx: solTx({ reference: REF, lamports: 1_000 }) }] });
  const r2 = await findPayment(q, { rpcFn: only });
  assert.equal(r2.signature, null);
  assert.equal(r2.underpaid.signature, "sigSmall");

  const none = await findPayment(q, { rpcFn: mockRpc({}) });
  assert.equal(none.signature, null);
});
