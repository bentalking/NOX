// On-Chain-Prüfung von Solana-Pay-Zahlungen (SOL & USDC-SPL) über JSON-RPC.
//
// Regeln (alle müssen erfüllt sein):
//  1. Die Transaktion enthält die eindeutige Solana-Pay-"reference" des Angebots (je Checkout neu, 32 Zufallsbytes).
//  2. Status "finalized" und ohne Fehler (tx.meta.err === null).
//  3. Empfänger = konfigurierte Adresse. SOL: Saldo-Zuwachs des Empfängerkontos.
//     USDC: Zuwachs der Token-Konten mit owner = Empfänger UND mint = USDC-Mint (andere Tokens zählen nicht).
//  4. Betrag in Basiseinheiten (Lamports bzw. 10^-6 USDC) ≥ angefragter Betrag (ganzzahlig, keine Rundungsfehler).
//  5. Blockzeit nicht vor Erstellung des Angebots (minus 2 min Uhren-Toleranz).
//  6. Eine Signatur kann nur EIN Angebot bezahlen (Wiederverwendungsschutz im Aufrufer, siehe index.mjs).
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const COMMITMENT = "finalized";

const RPC = () => (process.env.SOLANA_RPC_URL || "").trim() || "https://api.mainnet-beta.solana.com";

export async function rpc(method, params) {
  const res = await fetch(RPC(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(`RPC ${method}: ${data.error.message}`);
  return data.result;
}

/** "0.0123" → 12300000n bei 9 Dezimalstellen (ohne Float-Fehler) */
export function toBaseUnits(amount, decimals) {
  const [i, f = ""] = String(amount).split(".");
  if (!/^\d+$/.test(i) || !/^\d*$/.test(f)) throw new Error(`Ungültiger Betrag: ${amount}`);
  return BigInt(i + f.padEnd(decimals, "0").slice(0, decimals));
}

export const DECIMALS = { SOL: 9, USDC: 6 };

/**
 * Prüft EINE Transaktion (jsonParsed) gegen das Angebot.
 * @returns {{ok: true, received: bigint} | {ok: false, reason: string, received?: bigint}}
 */
export function checkTransaction(tx, { reference, recipient, asset, amountBase, mint = USDC_MINT, notBefore = 0 }) {
  if (!tx) return { ok: false, reason: "not_found" };
  if (tx.meta?.err) return { ok: false, reason: "tx_failed" };
  const keys = (tx.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey));
  const loaded = [...(tx.meta?.loadedAddresses?.writable ?? []), ...(tx.meta?.loadedAddresses?.readonly ?? [])];
  const allKeys = [...keys, ...loaded];
  if (reference && !allKeys.includes(reference)) return { ok: false, reason: "reference_missing" };
  if (notBefore && tx.blockTime && tx.blockTime * 1000 < notBefore - 120_000) return { ok: false, reason: "too_old" };

  let received = 0n;
  if (asset === "SOL") {
    const i = allKeys.indexOf(recipient);
    if (i < 0) return { ok: false, reason: "recipient_missing" };
    received = BigInt(tx.meta.postBalances[i]) - BigInt(tx.meta.preBalances[i]);
  } else if (asset === "USDC") {
    const pick = (arr) => {
      const m = new Map();
      for (const b of arr ?? []) if (b.owner === recipient && b.mint === mint) m.set(b.accountIndex, BigInt(b.uiTokenAmount.amount));
      return m;
    };
    const pre = pick(tx.meta.preTokenBalances);
    const post = pick(tx.meta.postTokenBalances);
    if (post.size === 0) return { ok: false, reason: "recipient_missing" };
    for (const [idx, v] of post) received += v - (pre.get(idx) ?? 0n);
  } else {
    return { ok: false, reason: "asset_unknown" };
  }
  if (received < BigInt(amountBase)) return { ok: false, reason: received > 0n ? "underpaid" : "no_transfer", received };
  return { ok: true, received };
}

/**
 * Sucht die Zahlung zu einem Angebot.
 * @param {object} q  { reference, recipient, asset, amountBase, createdAt }
 * @param {object} opts { rpcFn, isSignatureUsed(sig) }
 * @returns {Promise<{signature: string, received: bigint} | {signature: null, underpaid?: {signature, received}}>}
 */
export async function findPayment(q, { rpcFn = rpc, isSignatureUsed = () => false, mint = USDC_MINT } = {}) {
  const sigs = await rpcFn("getSignaturesForAddress", [q.reference, { limit: 20, commitment: COMMITMENT }]);
  let underpaid;
  for (const s of sigs ?? []) {
    if (s.err) continue;
    if (isSignatureUsed(s.signature)) continue;
    const tx = await rpcFn("getTransaction", [
      s.signature,
      { encoding: "jsonParsed", commitment: COMMITMENT, maxSupportedTransactionVersion: 0 },
    ]);
    const r = checkTransaction(tx, { ...q, mint, notBefore: q.createdAt });
    if (r.ok) return { signature: s.signature, received: r.received };
    if (r.reason === "underpaid") underpaid = { signature: s.signature, received: r.received };
  }
  return { signature: null, underpaid };
}

/** EUR-Preis von SOL bzw. USDC (CoinGecko, ohne Key), 60 s Cache */
const priceCache = new Map();
export async function eurPrice(asset, fetchFn = fetch) {
  const hit = priceCache.get(asset);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const id = asset === "SOL" ? "solana" : "usd-coin";
  const res = await fetchFn(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=eur`);
  const data = await res.json();
  const p = data?.[id]?.eur;
  if (!p) throw new Error("Kurs nicht verfügbar");
  priceCache.set(asset, { p, at: Date.now() });
  return p;
}
