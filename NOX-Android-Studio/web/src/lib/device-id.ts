/**
 * Store-konforme Geräte-Kennung für die Trial-Bindung.
 *
 * Echte Hardware-IDs (IMEI, Seriennummer, MAC) sind auf Android ≥10 und iOS
 * gesperrt und laut Google-/Apple-Richtlinien verboten. Stattdessen:
 *  - Android: ANDROID_ID (SSAID) über @capacitor/device. Bleibt bei Neuinstallation
 *    gleich (gebunden an Signierschlüssel + Nutzer + Gerät), ändert sich nur bei Werksreset.
 *  - iOS: zufällige UUID im Keychain (bleibt bei Neuinstallation erhalten),
 *    Fallback identifierForVendor.
 *  - Web: zufällige UUID im localStorage (nur Komfort, keine harte Sperre).
 * Zusätzlich bindet der Server die Trial an das Store-Konto (IAP App User ID)
 * und optional an Play Integrity / App Attest (siehe server/README.md).
 *
 * Gesendet wird nur ein SHA-256-Hash, nie die Roh-ID.
 */
import { Device } from "@capacitor/device";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { platform } from "@/lib/platform";

const KEY = "nox_device_uuid";
let cached: string | null = null;

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomId() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function rawId(): Promise<string> {
  const p = platform();
  if (p === "android") {
    const { identifier } = await Device.getId();
    if (identifier) return `android:${identifier}`;
  }
  if (p === "ios") {
    try {
      const existing = await SecureStorage.getItem(KEY);
      if (existing) return `ios:${existing}`;
      const fresh = randomId();
      await SecureStorage.setItem(KEY, fresh);
      return `ios:${fresh}`;
    } catch {
      const { identifier } = await Device.getId();
      return `ios-idfv:${identifier}`;
    }
  }
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = randomId();
    localStorage.setItem(KEY, id);
  }
  return `web:${id}`;
}

/** Stabiler, gehashter Geräte-Schlüssel (64 Hex-Zeichen). */
export async function getDeviceKey(): Promise<string> {
  if (cached) return cached;
  cached = await sha256Hex(`nox-v1|${await rawId()}`);
  return cached;
}
