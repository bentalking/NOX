import { ExternalLink, KeyRound, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { OPENAI_KEYS_URL, maskKey, useOpenAiKey, verifyOpenAiKey } from "@/lib/openai-key";
import { openExternal } from "@/lib/platform";

export function OpenAiKeyExplainer() {
  return (
    <div className="space-y-2 text-xs leading-relaxed text-muted">
      <p>
        Für die <b className="text-fg">Foto-Erkennung</b> nutzt NOX deinen eigenen OpenAI-Key. Du zahlst direkt bei OpenAI
        – meist unter 1 Cent pro Foto. Barcode-Scan und Lebensmittel-Suche funktionieren auch ohne Key.
      </p>
      <ol className="list-decimal space-y-0.5 pl-4">
        <li>Bei OpenAI anmelden und unter „API keys“ einen neuen Key erstellen.</li>
        <li>Auf dem OpenAI-Konto etwas Guthaben aufladen (z. B. 5 $).</li>
        <li>Key (beginnt mit „sk-“) hier einfügen.</li>
      </ol>
      <p>Der Key wird nur verschlüsselt auf diesem Gerät gespeichert und nur direkt an OpenAI gesendet – nie an NOX.</p>
      <button type="button" className="inline-flex items-center gap-1 font-medium text-fg underline" onClick={() => openExternal(OPENAI_KEYS_URL)}>
        platform.openai.com/api-keys <ExternalLink className="size-3" />
      </button>
    </div>
  );
}

export function OpenAiKeyForm({ onSaved }: { onSaved?: () => void }) {
  const { key, save, remove } = useOpenAiKey();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSave() {
    setBusy(true);
    try {
      const v = draft.trim();
      const check = await verifyOpenAiKey(v);
      if (check === "invalid") throw new Error("OpenAI hat diesen Key abgelehnt – bitte prüfen.");
      await save(v);
      setDraft("");
      toast.success(check === "offline" ? "Key gespeichert (konnte offline nicht geprüft werden)." : "Key geprüft und gespeichert.");
      onSaved?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <OpenAiKeyExplainer />
      {key ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2.5">
          <span className="font-mono text-xs">{maskKey(key)}</span>
          <Button
            variant="danger"
            size="sm"
            onClick={async () => {
              await remove();
              toast.success("Key von diesem Gerät entfernt.");
            }}
          >
            <Trash2 className="size-3.5" /> Entfernen
          </Button>
        </div>
      ) : null}
      <div className="flex gap-2">
        <Input
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={key ? "Neuen Key einfügen, um zu ersetzen" : "sk-…"}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="OpenAI-Key"
          className="h-11"
        />
        <Button className="h-11" onClick={onSave} disabled={busy || !draft.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Speichern
        </Button>
      </div>
    </div>
  );
}

export function OpenAiKeyDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved?: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Eigener OpenAI-Key">
        <OpenAiKeyForm
          onSaved={() => {
            onOpenChange(false);
            onSaved?.();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
