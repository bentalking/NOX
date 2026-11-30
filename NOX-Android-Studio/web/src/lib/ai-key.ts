/**
 * KI-Anbieter + eigener KI-Key des Kunden (Foto-Erkennung & KI-Freitext).
 *
 *  - Key NUR auf dem Gerät: Android Keystore / iOS Keychain (SecureStorage), im Web localStorage.
 *  - Ein Key je Anbieter; nie in Backups/Exporten, nie an den NOX-Server.
 *  - Die App ruft den gewählten Anbieter direkt auf (Groq, OpenRouter oder OpenAI).
 *  - Anbieter-Wahl und „Erweitert“-Einstellungen (URL/Modell, keine Geheimnisse) in localStorage.
 */
import { create } from "zustand";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { platform } from "@/lib/platform";
import { AI_KEY_RE, AI_PROVIDERS, DEFAULT_PROVIDER, MODEL_RE, isProviderId, type AiProviderId } from "@/lib/ai-providers";

const keyName = (id: AiProviderId) => `nox_ai_key_${id}`;
const LEGACY_OPENAI = "nox_openai_key";
const SETTINGS = "nox_ai_settings";

async function readSecure(name: string): Promise<string> {
  try {
    if (platform() === "web") return localStorage.getItem(name) ?? "";
    const v = await SecureStorage.getItem(name);
    return typeof v === "string" ? v : "";
  } catch {
    return "";
  }
}

async function writeSecure(name: string, v: string) {
  if (platform() === "web") {
    if (v) localStorage.setItem(name, v);
    else localStorage.removeItem(name);
    return;
  }
  if (v) await SecureStorage.setItem(name, v);
  else await SecureStorage.removeItem(name).catch(() => undefined);
}

type Custom = { url?: string; model?: string };
type Settings = { provider: AiProviderId; custom: Partial<Record<AiProviderId, Custom>> };

function readSettings(): Settings | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS) ?? "null");
    if (raw && isProviderId(raw.provider)) return { provider: raw.provider, custom: raw.custom ?? {} };
  } catch {
    /* ignore */
  }
  return null;
}
const writeSettings = (s: Settings) => localStorage.setItem(SETTINGS, JSON.stringify(s));

export function maskKey(k: string) {
  return k ? `${k.slice(0, 6)}…${k.slice(-4)}` : "";
}

export type AiConfig = { provider: AiProviderId; url: string; model: string; key: string; extra?: Record<string, unknown> };

type State = {
  provider: AiProviderId;
  custom: Settings["custom"];
  key: string; // Key des aktiven Anbieters, nur im Arbeitsspeicher
  loaded: boolean;
  load: () => Promise<void>;
  setProvider: (id: AiProviderId) => Promise<void>;
  save: (k: string) => Promise<void>;
  remove: () => Promise<void>;
  setCustom: (c: Custom) => void;
  resetCustom: () => void;
};

export const useAiKey = create<State>()((set, get) => ({
  provider: DEFAULT_PROVIDER,
  custom: {},
  key: "",
  loaded: false,
  load: async () => {
    let settings = readSettings();
    // Migration 1.2.1 → 1.2.2: bisheriger OpenAI-Key
    const legacy = await readSecure(LEGACY_OPENAI);
    if (legacy) {
      if (!(await readSecure(keyName("openai")))) await writeSecure(keyName("openai"), legacy);
      await writeSecure(LEGACY_OPENAI, "");
      settings ??= { provider: "openai", custom: {} };
    }
    // Migration aus dem alten App-Store-Feld (war in localStorage/Backups)
    try {
      const { useAppStore } = await import("@/lib/store");
      const old = useAppStore.getState().deepseekKey?.trim();
      if (old) {
        if (AI_KEY_RE.test(old) && old.startsWith("sk-") && !(await readSecure(keyName("openai")))) {
          await writeSecure(keyName("openai"), old);
          settings ??= { provider: "openai", custom: {} };
        }
        useAppStore.getState().setDeepseekKey("");
      }
    } catch {
      /* ignore */
    }
    settings ??= { provider: DEFAULT_PROVIDER, custom: {} };
    writeSettings(settings);
    set({ provider: settings.provider, custom: settings.custom, key: await readSecure(keyName(settings.provider)), loaded: true });
  },
  setProvider: async (id) => {
    const s = { provider: id, custom: get().custom };
    writeSettings(s);
    set({ provider: id, key: await readSecure(keyName(id)) });
  },
  save: async (k) => {
    const v = k.trim();
    if (!AI_KEY_RE.test(v)) throw new Error("Das sieht nicht wie ein gültiger KI-Key aus (20–200 Zeichen, ohne Leerzeichen).");
    await writeSecure(keyName(get().provider), v);
    set({ key: v, loaded: true });
  },
  remove: async () => {
    await writeSecure(keyName(get().provider), "");
    set({ key: "" });
  },
  setCustom: (c) => {
    const p = get().provider;
    const url = c.url?.trim();
    const model = c.model?.trim();
    if (url && !/^https:\/\/[^\s/]+\//i.test(url)) throw new Error("URL muss mit https:// beginnen.");
    if (model && !MODEL_RE.test(model)) throw new Error("Ungültiger Modellname.");
    const custom = { ...get().custom, [p]: { url: url || undefined, model: model || undefined } };
    writeSettings({ provider: p, custom });
    set({ custom });
  },
  resetCustom: () => {
    const p = get().provider;
    const custom = { ...get().custom };
    delete custom[p];
    writeSettings({ provider: p, custom });
    set({ custom });
  },
}));

/** Aktive Konfiguration (Anbieter-Standard + „Erweitert“-Overrides + Key) */
export function activeAiConfig(s: Pick<State, "provider" | "custom" | "key"> = useAiKey.getState()): AiConfig {
  const p = AI_PROVIDERS[s.provider];
  const c = s.custom[s.provider] ?? {};
  const url = c.url || p.url;
  return { provider: p.id, url, model: c.model || p.model, key: s.key, extra: url === p.url ? p.extra : undefined };
}

/** Kostenloser Key-Check beim gewählten Anbieter (Modell-Liste bzw. Key-Info). */
export async function verifyAiKey(id: AiProviderId, k: string): Promise<"ok" | "invalid" | "offline"> {
  try {
    const res = await fetch(AI_PROVIDERS[id].checkUrl, { headers: { Authorization: `Bearer ${k.trim()}` } });
    if (res.ok) return "ok";
    if (res.status === 401 || res.status === 403) return "invalid";
    return "ok"; // z. B. 429 – Key an sich gültig
  } catch {
    return "offline";
  }
}

/** Entfernt Keys aus Texten, bevor sie angezeigt/geloggt werden. */
export function scrubKey(text: string) {
  return text.replace(/\b(sk|gsk|sk-or)[-_][A-Za-z0-9_.-]{8,}/g, "[key]");
}
