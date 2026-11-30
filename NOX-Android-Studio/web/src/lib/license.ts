/**
 * Lizenz-/Trial-Logik:
 *  - 14 Tage kostenlos ab Erststart, gebunden an Geräte-Schlüssel (device-id.ts)
 *    und serverseitig gespeichert → Neuinstallation setzt die Trial NICHT zurück.
 *  - Danach einmalig 5 € → permanente Freischaltung:
 *      Store-Build: In-App-Kauf (iap.ts)
 *      Direct-Build/Web: Krypto (SOL/USDC) über Server-signiertes Lizenz-Token
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { APP_CONFIG, isStoreBuild } from "@/config/app-config";
import { apiPost, hasBackend } from "@/lib/api";
import { getDeviceKey } from "@/lib/device-id";
import { hasLifetimeEntitlement, iapAvailable } from "@/lib/iap";
import { verifyLicenseToken } from "@/lib/license-token";
import { platform } from "@/lib/platform";

const DAY = 86_400_000;
const SECURE_TRIAL_KEY = "nox_trial_started_at";

export type LifetimeSource = "iap" | "crypto" | "manual" | "admin" | "giveaway";

export type LicenseStatus =
  | { kind: "loading" }
  | { kind: "trial"; daysLeft: number; endsAt: number }
  | { kind: "expired" }
  | { kind: "lifetime"; source: LifetimeSource };

type LicenseState = {
  deviceKey: string;
  trialStartedAt: number | null;
  lastSeenAt: number;
  lifetimeSource: LifetimeSource | null;
  licenseToken: string;
  ready: boolean;
  init: () => Promise<void>;
  setLifetime: (source: LifetimeSource, token?: string) => void;
  redeemToken: (token: string) => boolean;
};

async function readSecureTrial(): Promise<number | null> {
  if (platform() === "web") return null;
  try {
    const v = await SecureStorage.getItem(SECURE_TRIAL_KEY);
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

async function writeSecureTrial(ts: number) {
  if (platform() === "web") return;
  try {
    await SecureStorage.setItem(SECURE_TRIAL_KEY, String(ts));
  } catch {
    /* ignore */
  }
}

function minDefined(...vals: (number | null | undefined)[]): number | null {
  const xs = vals.filter((v): v is number => typeof v === "number" && v > 0);
  return xs.length ? Math.min(...xs) : null;
}

export const useLicenseStore = create<LicenseState>()(
  persist(
    (set, get) => ({
      deviceKey: "",
      trialStartedAt: null,
      lastSeenAt: 0,
      lifetimeSource: null,
      licenseToken: "",
      ready: false,
      init: async () => {
        const deviceKey = await getDeviceKey();
        const now = Date.now();
        let trialStartedAt = minDefined(get().trialStartedAt, await readSecureTrial()) ?? now;

        if (hasBackend()) {
          try {
            const res = await apiPost<{ trialStartedAt: number; licenseToken?: string; licenseRevoked?: boolean }>(
              "/v1/trial/register",
              { deviceKey, platform: platform(), localTrialStartedAt: trialStartedAt },
            );
            // Server ist maßgeblich (frühester bekannter Start für dieses Gerät)
            if (res.trialStartedAt) trialStartedAt = res.trialStartedAt;
            const payload = res.licenseToken ? verifyLicenseToken(res.licenseToken, deviceKey) : null;
            if (res.licenseToken && payload?.kind === "lifetime") {
              set({ lifetimeSource: payload.source === "iap" ? "iap" : payload.source, licenseToken: res.licenseToken });
            } else if (res.licenseRevoked && get().lifetimeSource !== "iap") {
              // vom Admin deaktivierter Key
              set({ lifetimeSource: null, licenseToken: "" });
            }
          } catch {
            /* offline → lokaler Wert */
          }
        }
        await writeSecureTrial(trialStartedAt);

        // vorhandenes Token erneut prüfen (Manipulationsschutz)
        const token = get().licenseToken;
        if (token && !verifyLicenseToken(token, deviceKey)) {
          set({ licenseToken: "", lifetimeSource: get().lifetimeSource === "iap" ? "iap" : null });
        }

        set({
          deviceKey,
          trialStartedAt,
          lastSeenAt: Math.max(get().lastSeenAt, now),
          ready: true,
        });

        if (iapAvailable()) {
          try {
            if (await hasLifetimeEntitlement(deviceKey)) set({ lifetimeSource: "iap" });
            else if (get().lifetimeSource === "iap") set({ lifetimeSource: null });
          } catch {
            /* offline: letzten Stand behalten */
          }
        }
      },
      setLifetime: (source, token) => set({ lifetimeSource: source, licenseToken: token ?? get().licenseToken }),
      redeemToken: (token) => {
        const payload = verifyLicenseToken(token, get().deviceKey);
        if (payload?.kind !== "lifetime") return false;
        set({ lifetimeSource: payload.source === "iap" ? "crypto" : payload.source, licenseToken: token.trim() });
        return true;
      },
    }),
    {
      name: "nox-license-v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        trialStartedAt: s.trialStartedAt,
        lastSeenAt: s.lastSeenAt,
        lifetimeSource: s.lifetimeSource,
        licenseToken: s.licenseToken,
      }),
    },
  ),
);

export function computeStatus(s: Pick<LicenseState, "ready" | "trialStartedAt" | "lastSeenAt" | "lifetimeSource">): LicenseStatus {
  if (s.lifetimeSource) return { kind: "lifetime", source: s.lifetimeSource };
  if (!s.ready || !s.trialStartedAt) return { kind: "loading" };
  // Uhr zurückdrehen bringt nichts: es zählt die späteste je gesehene Zeit
  const now = Math.max(Date.now(), s.lastSeenAt);
  const endsAt = s.trialStartedAt + APP_CONFIG.trial.days * DAY;
  if (now >= endsAt) return { kind: "expired" };
  return { kind: "trial", daysLeft: Math.max(1, Math.ceil((endsAt - now) / DAY)), endsAt };
}

export function useLicenseStatus(): LicenseStatus {
  const ready = useLicenseStore((s) => s.ready);
  const trialStartedAt = useLicenseStore((s) => s.trialStartedAt);
  const lastSeenAt = useLicenseStore((s) => s.lastSeenAt);
  const lifetimeSource = useLicenseStore((s) => s.lifetimeSource);
  return computeStatus({ ready, trialStartedAt, lastSeenAt, lifetimeSource });
}

/** Darf der Nutzer in diesem Build einen Lizenz-Code (Krypto-Kauf) einlösen? */
export function canRedeemLicenseCode() {
  // Apple 3.1.1 verbietet eigene Freischalt-Codes in Store-Apps.
  if (isStoreBuild && platform() === "ios") return false;
  return true;
}

/** Krypto-Zahlung direkt in der App anzeigen? (nur außerhalb der Stores) */
export function showCryptoCheckout() {
  return !isStoreBuild || platform() === "web";
}
