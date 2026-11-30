import { generateKeyPairSync, createPublicKey, verify } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const { privateKey, publicKey } = generateKeyPairSync("ed25519");

export function setupEnv() {
  process.env.LICENSE_PRIVATE_KEY ??= Buffer.from(privateKey.export({ format: "pem", type: "pkcs8" })).toString("base64");
  process.env.DATA_FILE ??= join(tmpdir(), `nox-test-${process.pid}-${Date.now()}.json`);
}

const b64urlDecode = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

export function decodeToken(token) {
  const [p, s] = token.split(".");
  const pub = createPublicKey(publicKey.export({ format: "pem", type: "spki" }));
  const ok = verify(null, b64urlDecode(p), pub, b64urlDecode(s));
  return ok ? JSON.parse(b64urlDecode(p).toString("utf8")) : null;
}

export async function startServer(server) {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const req = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers };
  };
  return { base, post: (p, b, h) => req("POST", p, b, h), get: (p, h) => req("GET", p, undefined, h) };
}

// ---- Mock-Transaktionen im jsonParsed-Format von getTransaction ----
export const RECIPIENT = "A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export function solTx({ reference, recipient = RECIPIENT, lamports, err = null, blockTime = Math.floor(Date.now() / 1000) }) {
  return {
    blockTime,
    meta: { err, fee: 5000, preBalances: [10_000_000_000, 1_000_000, 0, 1], postBalances: [10_000_000_000 - lamports - 5000, 1_000_000 + lamports, 0, 1], preTokenBalances: [], postTokenBalances: [] },
    transaction: { message: { accountKeys: [{ pubkey: "Payer111111111111111111111111111111111111111" }, { pubkey: recipient }, { pubkey: reference }, { pubkey: "11111111111111111111111111111111" }] } },
  };
}

export function usdcTx({ reference, owner = RECIPIENT, mint = USDC, base, preBase = 2_000_000n, createAta = false, err = null, blockTime = Math.floor(Date.now() / 1000) }) {
  const bal = (accountIndex, o, amount) => ({ accountIndex, mint, owner: o, uiTokenAmount: { amount: String(amount), decimals: 6 } });
  return {
    blockTime,
    meta: {
      err,
      preBalances: [1, 1, 1, 1, 1],
      postBalances: [1, 1, 1, 1, 1],
      preTokenBalances: [bal(1, "Payer111111111111111111111111111111111111111", 100_000_000n), ...(createAta ? [] : [bal(2, owner, preBase)])],
      postTokenBalances: [bal(1, "Payer111111111111111111111111111111111111111", 100_000_000n - BigInt(base)), bal(2, owner, (createAta ? 0n : preBase) + BigInt(base))],
    },
    transaction: { message: { accountKeys: ["Payer111111111111111111111111111111111111111", "SrcAta1111111111111111111111111111111111111", "DstAta1111111111111111111111111111111111111", reference, "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"] } },
  };
}

/** Gemockter RPC: { [reference]: [{signature, tx, err?}] } */
export function mockRpc(byReference, calls = []) {
  const txs = new Map();
  for (const list of Object.values(byReference)) for (const e of list) txs.set(e.signature, e.tx);
  return async (method, params) => {
    calls.push({ method, params });
    if (method === "getSignaturesForAddress") return (byReference[params[0]] ?? []).map((e) => ({ signature: e.signature, err: e.err ?? null }));
    if (method === "getTransaction") return txs.get(params[0]) ?? null;
    throw new Error("unexpected " + method);
  };
}
