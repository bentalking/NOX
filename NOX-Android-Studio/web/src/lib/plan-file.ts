/** Manuelle Sicherung: Pläne als Datei exportieren (Downloads/Dokumente + Teilen-Menü) und wieder importieren. */
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isNative } from "@/lib/platform";
import { useAppStore } from "@/lib/store";

export function buildPlansExport() {
  const s = useAppStore.getState();
  return {
    format: "nox-plans",
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    app: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "",
    plan: s.plan,
    savedPlans: s.savedPlans,
    dayTemplates: s.dayTemplates,
    planConfig: s.planConfig,
  };
}

export function exportFileName(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `nox-plaene-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** Gibt zurück, wo die Datei gelandet ist (für die Meldung). */
export async function exportPlansFile(): Promise<string> {
  const json = JSON.stringify(buildPlansExport(), null, 2);
  const name = exportFileName();
  if (!isNative()) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return `Downloads/${name}`;
  }
  let savedTo = "";
  // 1) dauerhafte Kopie unter Dokumente/NOX (bleibt auch nach Deinstallation erhalten)
  try {
    await Filesystem.writeFile({ path: `NOX/${name}`, data: json, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
    savedTo = `Dokumente/NOX/${name}`;
  } catch {
    /* ältere Android-Versionen ohne Schreibrecht → nur Teilen */
  }
  // 2) Teilen-Menü (In Downloads speichern, Drive, WhatsApp an sich selbst …)
  try {
    const tmp = await Filesystem.writeFile({ path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: "NOX Trainingspläne", text: "NOX Trainingspläne (Backup)", files: [tmp.uri], dialogTitle: "Pläne sichern" });
  } catch {
    /* Teilen abgebrochen */
  }
  return savedTo || name;
}

export async function readFileText(file: File): Promise<string> {
  return await file.text();
}
