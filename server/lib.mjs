import { createPrivateKey, randomBytes, sign } from "node:crypto";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58(buf) {
  let n = BigInt("0x" + Buffer.from(buf).toString("hex"));
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of buf) {
    if (b === 0) out = "1" + out;
    else break;
  }
  return out;
}

export function b64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let key = null;
export function licenseKey() {
  if (key) return key;
  const b64 = process.env.LICENSE_PRIVATE_KEY;
  if (!b64) throw new Error("LICENSE_PRIVATE_KEY fehlt (npm run keygen)");
  key = createPrivateKey(Buffer.from(b64, "base64").toString("utf8"));
  return key;
}

/** Token: base64url(payload) "." base64url(ed25519-signatur über payload-bytes) */
export function signLicense(payload) {
  const bytes = Buffer.from(JSON.stringify(payload));
  const sig = sign(null, bytes, licenseKey());
  return `${b64url(bytes)}.${b64url(sig)}`;
}

export function newReference() {
  return base58(randomBytes(32));
}

export function newLicenseCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(12);
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
  return `NOX-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function ceilDecimals(n, d) {
  const f = 10 ** d;
  return Math.ceil(n * f) / f;
}
