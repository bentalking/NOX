/**
 * Dauerhafte Sicherung der App-Daten (Pläne, Splits, Vorlagen, Logs …).
 *
 *  - Primär: localStorage (zustand persist, Key „nox-app-v1“, versioniert – siehe plan-migrate.ts).
 *  - Spiegel: Capacitor Preferences (Android SharedPreferences / iOS UserDefaults). Ist localStorage leer
 *    (z. B. WebView-Daten geleert, Herkunft geändert, Android-Auto-Backup nur der Preferences zurückgespielt),
 *    wird der Stand beim Start automatisch von dort wiederhergestellt.
 *  - Vor jeder Schema-Migration wird der Rohstand einmalig als „nox-app-v1.backup-v<alt>“ aufgehoben.
 */
import { Preferences } from "@capacitor/preferences";
import { isNative } from "@/lib/platform";
import { STATE_VERSION, STORE_KEY } from "@/lib/plan-migrate";

const MIRROR_KEY = STORE_KEY; // gleicher Name in den Preferences
let lastMirrored = "";
let timer: ReturnType<typeof setTimeout> | null = null;

function storedVersion(raw: string | null): number | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw)?.version;
    return typeof v === "number" ? v : 0;
  } catch {
    return null;
  }
}

/** Vor dem Laden des Stores aufrufen (main.tsx). Gibt zurück, ob aus dem nativen Spiegel wiederhergestellt wurde. */
export async function prepareDurableStorage(): Promise<{ restored: boolean }> {
  let restored = false;
  try {
    let raw = localStorage.getItem(STORE_KEY);
    if (!raw && isNative()) {
      const { value } = await Preferences.get({ key: MIRROR_KEY });
      if (value && storedVersion(value) !== null) {
        localStorage.setItem(STORE_KEY, value);
        raw = value;
        restored = true;
      }
    }
    const v = storedVersion(raw);
    if (raw && v !== null && v < STATE_VERSION) {
      const snap = `${STORE_KEY}.backup-v${v}`;
      if (!localStorage.getItem(snap)) localStorage.setItem(snap, raw);
    }
    lastMirrored = isNative() ? ((await Preferences.get({ key: MIRROR_KEY })).value ?? "") : "";
  } catch {
    /* niemals den App-Start blockieren */
  }
  return { restored };
}

async function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!isNative()) return;
  const raw = localStorage.getItem(STORE_KEY);
  if (!raw || raw === lastMirrored) return;
  try {
    await Preferences.set({ key: MIRROR_KEY, value: raw });
    lastMirrored = raw;
  } catch {
    /* nächster Versuch beim nächsten Speichern */
  }
}

/** Nach jedem Speichern (entprellt) und beim Pausieren der App in die Preferences spiegeln. */
export function startDurableMirror(subscribe: (cb: () => void) => () => void) {
  if (!isNative()) return;
  subscribe(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), 1500);
  });
  void flush();
  void import("@capacitor/app").then(({ App }) => {
    void App.addListener("pause", () => void flush());
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush();
  });
}
