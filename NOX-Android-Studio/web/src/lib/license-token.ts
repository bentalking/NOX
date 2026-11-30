import nacl from "tweetnacl";
import { APP_CONFIG } from "@/config/app-config";

export type LicensePayload = {
  v: 1;
  kind: "lifetime" | "trial";
  deviceKey: string;
  source: "crypto" | "iap" | "manual" | "admin" | "giveaway";
  iat: number;
  /** nur bei kind=trial */
  trialStartedAt?: number;
  ref?: string;
};

function b64ToBytes(b64: string): Uint8Array {
  const norm = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(norm + "===".slice((norm.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Token-Format: base64url(JSON-Payload) + "." + base64url(Ed25519-Signatur)
 * Signiert vom Lizenz-Server (server/), geprüft offline mit dem Public Key.
 */
export function verifyLicenseToken(token: string, deviceKey: string): LicensePayload | null {
  const pub = APP_CONFIG.license.publicKeyB64;
  if (!pub || !token.includes(".")) return null;
  try {
    const [p, s] = token.trim().split(".");
    const payloadBytes = b64ToBytes(p);
    const ok = nacl.sign.detached.verify(payloadBytes, b64ToBytes(s), b64ToBytes(pub));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as LicensePayload;
    if (payload.v !== 1 || payload.deviceKey !== deviceKey) return null;
    return payload;
  } catch {
    return null;
  }
}
