/**
 * Eigener OpenAI-Key des Kunden (für Foto-Erkennung & KI-Freitext).
 *
 *  - Gespeichert NUR auf dem Gerät: Android Keystore / iOS Keychain (SecureStorage), im Web localStorage.
 *  - Nicht in Backups/Exporten, nicht im zustand-Store, nicht an den NOX-Server.
 *  - Die App ruft OpenAI direkt auf (https://api.openai.com) – der Key verlässt das Gerät nur Richtung OpenAI.
 */
import { create } from "zustand";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { platform } from "@/lib/platform";

const STORAGE_KEY = "nox_openai_key";
export const OPENAI_KEYS_URL = "https://platform.openai.com/api-keys";
export const OPENAI_KEY_RE = /^sk-[A-Za-z0-9_-]{20,200}$/;

async function readStored(): Promise<string> {
  try {
    if (platform() === "web") return localStorage.getItem(STORAGE_KEY) ?? "";
    const v = await SecureStorage.getItem(STORAGE_KEY);
    return typeof v === "string" ? v : "";
  } catch {
    return "";
  }
}

async function writeStored(v: string) {
  if (platform() === "web") {
    if (v) localStorage.setItem(STORAGE_KEY, v);
    else localStorage.removeItem(STORAGE_KEY);
    return;
  }
  if (v) await SecureStorage.setItem(STORAGE_KEY, v);
  else await SecureStorage.removeItem(STORAGE_KEY);
}

export function maskKey(k: string) {
  return k ? `${k.slice(0, 7)}…${k.slice(-4)}` : "";
}

type KeyState = {
  key: string; // nur im Arbeitsspeicher
  loaded: boolean;
  load: () => Promise<void>;
  save: (k: string) => Promise<void>;
  remove: () => Promise<void>;
};

export const useOpenAiKey = create<KeyState>()((set) => ({
  key: "",
  loaded: false,
  load: async () => {
    let key = await readStored();
    // Migration: früherer Key im App-Store (localStorage/Backups) → sicheren Speicher, dort löschen
    try {
      const { useAppStore } = await import("@/lib/store");
      const legacy = useAppStore.getState().deepseekKey?.trim();
      if (legacy) {
        if (!key && OPENAI_KEY_RE.test(legacy)) {
          key = legacy;
          await writeStored(key);
        }
        useAppStore.getState().setDeepseekKey("");
      }
    } catch {
      /* ignore */
    }
    set({ key, loaded: true });
  },
  save: async (k) => {
    const v = k.trim();
    if (!OPENAI_KEY_RE.test(v)) throw new Error("Das sieht nicht wie ein OpenAI-Key aus (beginnt mit „sk-“).");
    await writeStored(v);
    set({ key: v, loaded: true });
  },
  remove: async () => {
    await writeStored("");
    set({ key: "" });
  },
}));

/** Prüft den Key bei OpenAI (GET /v1/models, kostet nichts). */
export async function verifyOpenAiKey(k: string): Promise<"ok" | "invalid" | "offline"> {
  try {
    const res = await fetch("https://api.openai.com/v1/models?limit=1", { headers: { Authorization: `Bearer ${k.trim()}` } });
    if (res.ok) return "ok";
    if (res.status === 401 || res.status === 403) return "invalid";
    return "ok"; // z. B. 429 – Key an sich gültig
  } catch {
    return "offline";
  }
}

/** Entfernt Keys aus Fehlermeldungen, bevor sie angezeigt/geloggt werden. */
export function scrubKey(text: string) {
  return text.replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-…");
}
