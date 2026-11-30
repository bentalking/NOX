// Erzeugt ein Ed25519-Schlüsselpaar für Lizenz-Tokens.
//   PRIVATE  → nur in die Server-Umgebung (LICENSE_PRIVATE_KEY), NIE committen
//   PUBLIC   → in die App (VITE_LICENSE_PUBLIC_KEY)
import { generateKeyPairSync } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const rawPub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
console.log("VITE_LICENSE_PUBLIC_KEY=" + rawPub.toString("base64"));
console.log("LICENSE_PRIVATE_KEY=" + Buffer.from(pem).toString("base64"));
