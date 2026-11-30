// On-Chain-Prüfung von Solana-Pay-Zahlungen (SOL & USDC-SPL) über JSON-RPC.
const RPC = () => process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

async function rpc(method, params) {
  const res = await fetch(RPC(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await res.json();
  if (data.error) throw new Error(`RPC ${method}: ${data.error.message}`);
  return data.result;
}

/**
 * Sucht eine bestätigte Transaktion, die die Solana-Pay-"reference" enthält
 * und mindestens `amount` an `recipient` überweist.
 * @returns {Promise<string|null>} Signatur oder null
 */
export async function findPayment({ reference, recipient, amount, asset, mint }) {
  const sigs = await rpc("getSignaturesForAddress", [reference, { limit: 10, commitment: "confirmed" }]);
  for (const s of sigs ?? []) {
    if (s.err) continue;
    const tx = await rpc("getTransaction", [
      s.signature,
      { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 },
    ]);
    if (!tx || tx.meta?.err) continue;
    const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
    if (asset === "SOL") {
      const i = keys.indexOf(recipient);
      if (i < 0) continue;
      const received = (tx.meta.postBalances[i] - tx.meta.preBalances[i]) / 1e9;
      if (received >= amount * 0.995) return s.signature;
    } else {
      const sum = (arr) =>
        (arr ?? [])
          .filter((b) => b.owner === recipient && b.mint === mint)
          .reduce((n, b) => n + Number(b.uiTokenAmount.uiAmountString ?? b.uiTokenAmount.uiAmount ?? 0), 0);
      const received = sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances);
      if (received >= amount * 0.995) return s.signature;
    }
  }
  return null;
}

/** EUR-Preis von SOL bzw. USDC (CoinGecko, ohne Key) */
export async function eurPrice(asset) {
  const id = asset === "SOL" ? "solana" : "usd-coin";
  const res = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=eur`);
  const data = await res.json();
  const p = data?.[id]?.eur;
  if (!p) throw new Error("Kurs nicht verfügbar");
  return p;
}
