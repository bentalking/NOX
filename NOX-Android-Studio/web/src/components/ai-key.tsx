import { ChevronDown, ExternalLink, KeyRound, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { activeAiConfig, maskKey, useAiKey, verifyAiKey } from "@/lib/ai-key";
import { AI_PROVIDERS, type AiProviderId } from "@/lib/ai-providers";
import { openExternal } from "@/lib/platform";
import { cn } from "@/lib/utils";

const ORDER: AiProviderId[] = ["groq", "openrouter", "openai"];

function ProviderPicker() {
  const provider = useAiKey((s) => s.provider);
  const setProvider = useAiKey((s) => s.setProvider);
  return (
    <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="KI-Anbieter">
      {ORDER.map((id) => {
        const p = AI_PROVIDERS[id];
        const active = id === provider;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => void setProvider(id)}
            className={cn(
              "tap flex flex-col items-center rounded-xl px-2 py-2 text-xs font-semibold shadow-[var(--shadow-border)]",
              active ? "bg-primary text-primary-fg" : "bg-surface-2 text-fg",
            )}
          >
            {p.label}
            <span className={cn("text-[10px] font-normal", active ? "opacity-80" : "text-subtle")}>{p.badge}</span>
          </button>
        );
      })}
    </div>
  );
}

function Advanced() {
  const state = useAiKey();
  const p = AI_PROVIDERS[state.provider];
  const cfg = activeAiConfig(state);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(cfg.url);
  const [model, setModel] = useState(cfg.model);
  useEffect(() => {
    setUrl(cfg.url);
    setModel(cfg.model);
  }, [cfg.url, cfg.model]);
  return (
    <div className="rounded-xl bg-surface-2/60 px-3 py-2">
      <button type="button" className="flex w-full items-center justify-between text-xs font-medium text-muted" onClick={() => setOpen(!open)} aria-expanded={open}>
        Erweitert (URL & Modell)
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="mt-2 flex flex-col gap-2">
          <label className="text-[11px] text-subtle">
            API-URL
            <Input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="API-URL" className="mt-1 h-9 text-xs" />
          </label>
          <label className="text-[11px] text-subtle">
            Modell
            <Input value={model} onChange={(e) => setModel(e.target.value)} aria-label="Modell" className="mt-1 h-9 text-xs" />
          </label>
          <p className="text-[11px] text-subtle">
            Standard: {p.model}. Das Modell muss Bilder verstehen (Vision). Der Key wird an die hier eingetragene URL gesendet.
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                try {
                  state.setCustom({ url: url === p.url ? "" : url, model: model === p.model ? "" : model });
                  toast.success("Gespeichert.");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Ungültig");
                }
              }}
            >
              Übernehmen
            </Button>
            <Button size="sm" variant="ghost" onClick={() => state.resetCustom()}>
              <RotateCcw className="size-3.5" /> Standard
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AiKeyForm({ onSaved }: { onSaved?: () => void }) {
  const { key, provider, save, remove } = useAiKey();
  const p = AI_PROVIDERS[provider];
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSave() {
    setBusy(true);
    try {
      const v = draft.trim();
      const check = await verifyAiKey(provider, v);
      if (check === "invalid") throw new Error(`${p.label} hat diesen Key abgelehnt – bitte prüfen.`);
      await save(v);
      setDraft("");
      toast.success(check === "offline" ? "Key gespeichert (offline nicht geprüft)." : "Key geprüft und gespeichert.");
      onSaved?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-muted">
        Für die <b className="text-fg">Foto-Erkennung</b> nutzt NOX einen KI-Anbieter deiner Wahl mit deinem eigenen KI-Key.
        <b className="text-fg"> Groq</b> und <b className="text-fg">OpenRouter</b> haben ein kostenloses Kontingent. Barcode-Scan und
        Lebensmittel-Suche funktionieren auch ohne Key.
      </p>
      <ProviderPicker />
      <div className="space-y-2 text-xs leading-relaxed text-muted">
        <p className="font-medium text-fg">So bekommst du deinen {p.label}-Key:</p>
        <ol className="list-decimal space-y-0.5 pl-4">
          {p.guide.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ol>
        <button type="button" className="inline-flex items-center gap-1 font-medium text-fg underline" onClick={() => openExternal(p.keysUrl)}>
          {p.keysLabel} <ExternalLink className="size-3" />
        </button>
        <p className="text-subtle">{p.note}</p>
        <p>
          Der Key wird nur verschlüsselt auf diesem Gerät gespeichert und nur direkt an {p.label} gesendet – nie an NOX. Fotos
          gehen nur bei Nutzung der Foto-Erkennung direkt an {p.label}.
        </p>
      </div>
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
          placeholder={key ? "Neuen Key einfügen, um zu ersetzen" : p.keyPlaceholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="KI-Key"
          className="h-11"
        />
        <Button className="h-11" onClick={onSave} disabled={busy || !draft.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Speichern
        </Button>
      </div>
      <Advanced />
    </div>
  );
}

export function AiKeyDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved?: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="KI-Anbieter für Foto-Erkennung">
        <AiKeyForm
          onSaved={() => {
            onOpenChange(false);
            onSaved?.();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
