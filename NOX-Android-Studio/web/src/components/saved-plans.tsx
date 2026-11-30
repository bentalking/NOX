import { Check, Download, FolderOpen, Save, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { WEEKDAYS } from "@/lib/date";
import { planFingerprint, suggestPlanName } from "@/lib/plan-migrate";
import { exportPlansFile } from "@/lib/plan-file";
import { useAppStore } from "@/lib/store";
import type { SavedPlan } from "@/lib/types";
import { cn } from "@/lib/utils";

function daysSummary(p: SavedPlan) {
  return [...p.days]
    .sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7))
    .filter((d) => !d.rest && d.exercises.length)
    .map((d) => WEEKDAYS.find((w) => w.id === d.weekday)?.short ?? "?")
    .join(" · ");
}

export function SavedPlansCard() {
  const plan = useAppStore((s) => s.plan);
  const savedPlans = useAppStore((s) => s.savedPlans);
  const saveCurrentPlan = useAppStore((s) => s.saveCurrentPlan);
  const applySavedPlan = useAppStore((s) => s.applySavedPlan);
  const removeSavedPlan = useAppStore((s) => s.removeSavedPlan);
  const importData = useAppStore((s) => s.importData);
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const currentFp = planFingerprint(plan);

  function doImport(text: string) {
    try {
      const r = importData(text);
      if (r.plans === 0 && !r.applied) toast.success("Alles schon vorhanden – nichts doppelt angelegt.");
      else toast.success(`${r.plans} Split${r.plans === 1 ? "" : "s"} importiert${r.applied ? ` · „${r.applied}“ ist aktiv` : ""}`);
      setPasteOpen(false);
      setPasteText("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import fehlgeschlagen");
    }
  }

  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-medium text-muted">Meine Splits</p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setName(savedPlans.find((p) => p.fingerprint === currentFp)?.name ?? suggestPlanName(plan));
            setSaveOpen(true);
          }}
        >
          <Save className="size-3.5" /> Speichern
        </Button>
      </div>
      {savedPlans.length === 0 ? (
        <p className="px-1 pb-1 text-xs text-subtle">Noch keine Splits gespeichert. Dein Plan wird bei Updates automatisch übernommen.</p>
      ) : (
        <ul className="flex flex-col gap-1.5" aria-label="Meine Splits">
          {savedPlans.map((p) => {
            const active = p.fingerprint === currentFp;
            return (
              <li key={p.id} className={cn("flex items-center gap-2 rounded-xl px-3 py-2", active ? "bg-primary/15 ring-1 ring-primary/40" : "bg-surface-2")}>
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => {
                    if (active) return;
                    applySavedPlan(p.id);
                    toast.success(`„${p.name}“ ist jetzt dein Plan`);
                  }}
                >
                  <span className="block truncate text-sm font-semibold">{p.name}</span>
                  <span className="block text-[11px] text-subtle">{daysSummary(p) || "nur Ruhetage"}</span>
                </button>
                {active ? <Check className="size-4 shrink-0 text-primary" aria-label="aktiv" /> : null}
                <button
                  type="button"
                  className="size-8 shrink-0 text-subtle hover:text-danger"
                  aria-label={`${p.name} löschen`}
                  onClick={() => {
                    removeSavedPlan(p.id);
                    toast.success(`„${p.name}“ entfernt`);
                  }}
                >
                  <Trash2 className="mx-auto size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              const where = await exportPlansFile();
              toast.success(`Pläne exportiert: ${where}`);
            } catch {
              toast.error("Export fehlgeschlagen");
            }
          }}
        >
          <Download className="size-3.5" /> Als Datei exportieren
        </Button>
        <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
          <FolderOpen className="size-3.5" /> Datei importieren
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setPasteOpen(true)}>
          Text einfügen
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json,text/plain"
        className="sr-only"
        aria-label="Plan-Datei importieren"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) doImport(await f.text());
        }}
      />
      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent title="Split speichern">
          <div className="flex flex-col gap-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Name des Splits" placeholder="z. B. Brust Rücken / Schultern Arme" />
            <Button
              onClick={() => {
                const p = saveCurrentPlan(name);
                setSaveOpen(false);
                if (p) toast.success(`„${p.name}“ gespeichert`);
              }}
            >
              Speichern
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent title="Plan-Daten einfügen">
          <div className="flex flex-col gap-3">
            <p className="text-xs text-muted">Inhalt einer NOX-Export-Datei oder eines Backups (JSON) hier einfügen.</p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              aria-label="Plan-Daten"
              className="h-40 w-full rounded-md bg-surface-2 p-3 font-mono text-[11px] text-fg outline-none"
            />
            <Button onClick={() => doImport(pasteText)} disabled={!pasteText.trim()}>
              Importieren
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
