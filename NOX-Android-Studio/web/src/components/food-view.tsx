import { Barcode, Camera, Globe, Loader2, PenLine, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { defaultMeal, MEALS, PortionSheet } from "@/components/portion-sheet";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress";
import { blobToDataUrl, recognizeFoodPhoto, scanBarcode, takeFoodPhoto } from "@/lib/food-capture";
import { AiKeyDialog } from "@/components/ai-key";
import { activeAiConfig, useAiKey } from "@/lib/ai-key";
import { QUICK_FOODS } from "@/lib/food-db";
import { analyzeFoodWithAI } from "@/lib/food-ai";
import { foodByName, parseFoodText } from "@/lib/food-parser";
import {
  type FoodCandidate,
  localCandidates,
  lookupBarcode,
  portionFor,
  searchOnline,
  SOURCE_LABEL,
} from "@/lib/food-search";
import { analyzeFoodSmart } from "@/lib/local-ai";
import { sumFoods } from "@/lib/macros";
import { isNative } from "@/lib/platform";
import { rewardFoodLogged, rewardScan } from "@/lib/rewards";
import { useAppStore } from "@/lib/store";
import type { FoodEntry, MealType } from "@/lib/types";
import { cn, fmt, uid } from "@/lib/utils";

type Props = { date: string };

type Row = { candidate: FoodCandidate; grams: number };

function candidateFromName(name: string, per100?: { kcal: number; protein: number; carbs: number; fat: number }): FoodCandidate | null {
  const db = foodByName(name);
  if (db) return { ...db, id: `local:${db.name}`, source: "local" };
  if (!per100) return null;
  return { id: uid("tmp"), name, aliases: [], source: "off", ...per100 };
}

const SOURCE_TO_ENTRY: Record<FoodCandidate["source"], FoodEntry["source"]> = {
  local: "local",
  custom: "custom",
  off: "off",
  usda: "usda",
  ai: "photo",
};

export function FoodView({ date }: Props) {
  const profile = useAppStore((s) => s.profile);
  const aiState = useAiKey();
  const userKey = aiState.key;
  const [keyDialog, setKeyDialog] = useState(false);
  const log = useAppStore((s) => s.logs[date]);
  const addFood = useAppStore((s) => s.addFood);
  const removeFood = useAppStore((s) => s.removeFood);
  const customFoods = useAppStore((s) => s.customFoods);
  const recentFoods = useAppStore((s) => s.recentFoods);
  const addCustomFood = useAppStore((s) => s.addCustomFood);
  const pushRecentFood = useAppStore((s) => s.pushRecentFood);

  const [query, setQuery] = useState("");
  const [online, setOnline] = useState<FoodCandidate[]>([]);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [selected, setSelected] = useState<{ candidate: FoodCandidate; grams?: number } | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [rowsTitle, setRowsTitle] = useState("");
  const [rowsSource, setRowsSource] = useState<FoodEntry["source"]>("local");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "photo" | "barcode" | "text">("");
  const [textOpen, setTextOpen] = useState(false);
  const [text, setText] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [codeOpen, setCodeOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const foods = log?.foods ?? [];
  const eaten = sumFoods(foods);
  const local = useMemo(() => (query.trim() ? localCandidates(query, customFoods, 8) : []), [query, customFoods]);

  // Online-Suche mit Debounce
  useEffect(() => {
    const q = query.trim();
    setOnline([]);
    if (q.length < 3) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setOnlineBusy(true);
      const res = await searchOnline(q);
      if (!cancelled) {
        setOnline(res);
        setOnlineBusy(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setOnlineBusy(false);
    };
  }, [query]);

  function commitOne(c: FoodCandidate, grams: number, meal: MealType, source?: FoodEntry["source"]) {
    const p = portionFor(c, grams);
    addFood(date, {
      name: c.name,
      brand: c.brand,
      grams: p.grams,
      kcal: p.kcal,
      protein: p.protein,
      carbs: p.carbs,
      fat: p.fat,
      meal,
      source: source ?? SOURCE_TO_ENTRY[c.source],
    } as Omit<FoodEntry, "id" | "createdAt">);
    if (c.source !== "ai") pushRecentFood(c);
    rewardFoodLogged(date, `${date}:${Date.now()}:${c.name}`);
  }

  function confirmRows() {
    if (!rows) return;
    const meal = defaultMeal();
    const valid = rows.filter((r) => r.grams > 0);
    for (const r of valid) commitOne(r.candidate, r.grams, meal, rowsSource);
    toast.success(`${valid.length} ${valid.length === 1 ? "Eintrag" : "Einträge"} gespeichert`);
    setRows(null);
    setPhotoUrl(null);
  }

  async function handleBarcode(code: string) {
    setBusy("barcode");
    try {
      const c = await lookupBarcode(code);
      rewardScan(date);
      if (!c) {
        toast.error(`Produkt ${code} nicht gefunden – bitte als eigenes Lebensmittel anlegen.`);
        setCustomOpen(true);
        return;
      }
      setSelected({ candidate: c, grams: c.servingGrams });
    } finally {
      setBusy("");
    }
  }

  async function onScan() {
    if (!isNative()) {
      setCodeOpen(true);
      return;
    }
    try {
      const code = await scanBarcode();
      if (code) await handleBarcode(code);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Scan fehlgeschlagen");
    }
  }

  async function analyzePhoto(dataUrl: string) {
    setBusy("photo");
    setPhotoUrl(dataUrl);
    try {
      const items = await recognizeFoodPhoto(dataUrl, activeAiConfig(aiState));
      rewardScan(date);
      if (!items.length) {
        toast.error("Nichts erkannt – bitte suchen oder manuell eintragen.");
        setPhotoUrl(null);
        return;
      }
      setRowsSource("photo");
      setRowsTitle("Auf dem Foto erkannt");
      setRows(items.map((i) => ({ candidate: i.candidate, grams: i.estimatedGrams })));
    } catch (e) {
      setPhotoUrl(null);
      toast.error(e instanceof Error ? e.message : "Foto-Analyse fehlgeschlagen");
    } finally {
      setBusy("");
    }
  }

  async function onPhoto() {
    if (!userKey) {
      // Erste Nutzung: Key abfragen (Barcode/Suche gehen weiterhin ohne Key)
      setKeyDialog(true);
      return;
    }
    if (!isNative()) {
      fileRef.current?.click();
      return;
    }
    try {
      const dataUrl = await takeFoodPhoto();
      if (dataUrl) await analyzePhoto(dataUrl);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (!/cancel/i.test(msg)) toast.error(msg || "Kamera nicht verfügbar");
    }
  }

  async function analyzeText() {
    const value = text.trim();
    if (!value) return;
    setBusy("text");
    try {
      let parsed = parseFoodText(value);
      let source: FoodEntry["source"] = "local";
      if (!parsed.length) {
        const smart = await analyzeFoodSmart(value);
        if (!smart.offline) {
          // Open Food Facts liefert Werte pro 100 g → Menge muss der Nutzer eintragen
          const mapped = smart.items
            .map<Row | null>((p) => {
              const c = candidateFromName(p.name, { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat });
              return c ? { candidate: c, grams: 0 } : null;
            })
            .filter((r): r is Row => Boolean(r));
          if (mapped.length) {
            setRowsSource("off");
            setRowsTitle("Gefunden – Menge eingeben");
            setRows(mapped);
            setTextOpen(false);
            setText("");
            return;
          }
        }
        parsed = smart.items;
      }
      if (!parsed.length && userKey.trim()) {
        try {
          parsed = await analyzeFoodWithAI(value, activeAiConfig(aiState));
          source = "ai";
        } catch {
          /* ignore */
        }
      }
      const mapped = parsed
        .map<Row | null>((p) => {
          const per100 =
            p.grams > 0
              ? { kcal: (p.kcal / p.grams) * 100, protein: (p.protein / p.grams) * 100, carbs: (p.carbs / p.grams) * 100, fat: (p.fat / p.grams) * 100 }
              : undefined;
          const c = candidateFromName(p.name, per100);
          return c ? { candidate: c, grams: p.grams } : null;
        })
        .filter((r): r is Row => Boolean(r));
      if (!mapped.length) {
        toast.error("Nichts erkannt – genauer schreiben oder suchen.");
        return;
      }
      setRowsSource(source);
      setRowsTitle("Erkannt – Mengen prüfen");
      setRows(mapped);
      setTextOpen(false);
      setText("");
    } finally {
      setBusy("");
    }
  }

  const byMeal = MEALS.map((m) => ({
    ...m,
    items: foods.filter((f) => (f.meal ?? "snack") === m.id),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Ernährung · Reset 0:00" title="Essen" />

      {/* Tagesbilanz */}
      <Card>
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs text-muted">Noch übrig</p>
            <p className="font-heading text-3xl font-semibold tabular-nums">
              {fmt(Math.round(profile.calorieGoal - eaten.kcal))}
              <span className="ml-1 text-sm font-normal text-muted">kcal</span>
            </p>
          </div>
          <p className="text-xs text-muted tabular-nums">
            {fmt(Math.round(eaten.kcal))} / {fmt(profile.calorieGoal)} kcal
          </p>
        </div>
        <ProgressBar value={eaten.kcal / Math.max(1, profile.calorieGoal)} className="mt-3" />
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[
            { l: "Protein", v: eaten.protein, g: profile.proteinGoal, tone: "bg-ok" },
            { l: "Kohlenhydrate", v: eaten.carbs, g: profile.carbGoal, tone: "bg-primary" },
            { l: "Fett", v: eaten.fat, g: profile.fatGoal, tone: "bg-warn" },
          ].map((m) => (
            <div key={m.l}>
              <p className="text-[11px] text-muted">{m.l}</p>
              <p className="text-sm font-semibold tabular-nums">
                {fmt(Math.round(m.v))}
                <span className="font-normal text-muted">/{fmt(m.g)} g</span>
              </p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div className={cn("h-full rounded-full", m.tone)} style={{ width: `${Math.min(100, (m.v / Math.max(1, m.g)) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Schnellaktionen */}
      <div className="grid grid-cols-3 gap-2">
        <ActionButton icon={<Barcode className="size-5" />} label="Barcode" busy={busy === "barcode"} onClick={onScan} />
        <ActionButton icon={<Camera className="size-5" />} label="Foto" hint={userKey ? undefined : "KI-Key nötig"} busy={busy === "photo"} onClick={onPhoto} />
        <ActionButton icon={<PenLine className="size-5" />} label="Freitext" busy={busy === "text"} onClick={() => setTextOpen(true)} />
      </div>
      <input
        ref={fileRef}
        className="sr-only"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) await analyzePhoto(await blobToDataUrl(file));
        }}
      />
      <AiKeyDialog open={keyDialog} onOpenChange={setKeyDialog} onSaved={() => toast.success("Fertig! Tippe jetzt auf „Foto“.")} />

      {/* Suche */}
      <Card>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
          <Input
            className="h-12 pl-10 text-base"
            placeholder="Lebensmittel oder Marke suchen…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            enterKeyHint="search"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} className="absolute top-1/2 right-2 size-8 -translate-y-1/2 text-subtle" aria-label="Leeren">
              <X className="mx-auto size-4" />
            </button>
          ) : null}
        </div>

        {query.trim() ? (
          <div className="mt-3 space-y-1">
            {local.map((c) => (
              <CandidateRow key={c.id} c={c} onClick={() => setSelected({ candidate: c })} />
            ))}
            {query.trim().length >= 3 ? (
              <div className="flex items-center gap-2 px-2 pt-2 text-[11px] font-semibold tracking-wide text-subtle uppercase">
                <Globe className="size-3.5" /> Weltweite Datenbank
                {onlineBusy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              </div>
            ) : null}
            {online.map((c) => (
              <CandidateRow key={c.id} c={c} onClick={() => setSelected({ candidate: c, grams: c.servingGrams })} />
            ))}
            {!onlineBusy && query.trim().length >= 3 && !local.length && !online.length ? (
              <p className="px-2 py-2 text-xs text-muted">Nichts gefunden.</p>
            ) : null}
            <button
              type="button"
              onClick={() => setCustomOpen(true)}
              className="tap flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left text-sm text-primary"
            >
              <Plus className="size-4" /> „{query.trim()}“ als eigenes Lebensmittel anlegen
            </button>
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-[11px] font-semibold tracking-wide text-subtle uppercase">
              {recentFoods.length ? "Zuletzt gegessen" : "Beliebt"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(recentFoods.length
                ? recentFoods.slice(0, 12)
                : QUICK_FOODS.map((q) => candidateFromName(q.name)).filter((c): c is FoodCandidate => Boolean(c))
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelected({ candidate: c })}
                  className="tap rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium shadow-[var(--shadow-border)]"
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Heute */}
      <Card>
        <CardHeader title="Heute gegessen" subtitle={`${foods.length} Einträge`} />
        {foods.length === 0 ? (
          <p className="mt-3 text-xs text-muted">Noch nichts eingetragen. Suche, scanne oder fotografiere dein Essen.</p>
        ) : (
          <div className="mt-3 space-y-4">
            {byMeal.map((g) => {
              const t = sumFoods(g.items);
              return (
                <div key={g.id}>
                  <div className="flex items-center justify-between px-1 text-[11px] font-semibold tracking-wide text-subtle uppercase">
                    <span>{g.label}</span>
                    <span className="tabular-nums">{fmt(Math.round(t.kcal))} kcal</span>
                  </div>
                  <div className="mt-1.5 space-y-1.5">
                    {g.items.map((f) => (
                      <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{f.name}</p>
                          <p className="text-xs text-muted tabular-nums">
                            {fmt(f.grams, 0)} g · {fmt(f.kcal)} kcal · P {fmt(f.protein, 1)} · KH {fmt(f.carbs, 1)} · F {fmt(f.fat, 1)}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="size-9 shrink-0 text-subtle hover:text-danger"
                          onClick={() => removeFood(date, f.id)}
                          aria-label={`${f.name} löschen`}
                        >
                          <Trash2 className="mx-auto size-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <p className="px-2 text-center text-[10px] leading-relaxed text-subtle">
        Nährwerte: NOX-Datenbank, Open Food Facts (ODbL), USDA FoodData Central. Angaben ohne Gewähr – keine
        medizinische Beratung.
      </p>

      {/* Portionsabfrage */}
      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <PortionSheet
            key={selected.candidate.id}
            candidate={selected.candidate}
            initialGrams={selected.grams}
            onConfirm={(grams, meal) => {
              commitOne(selected.candidate, grams, meal);
              toast.success(`${selected.candidate.name} · ${fmt(grams)} g eingetragen`);
              setSelected(null);
              setQuery("");
            }}
          />
        ) : null}
      </Dialog>

      {/* Mehrere Treffer (Foto / Freitext) */}
      <Dialog open={Boolean(rows)} onOpenChange={(o) => !o && (setRows(null), setPhotoUrl(null))}>
        {rows ? (
          <DialogContent title={rowsTitle}>
            {photoUrl ? <img src={photoUrl} alt="Dein Essen" className="mb-3 max-h-44 w-full rounded-xl object-cover" /> : null}
            <p className="mb-2 text-xs text-muted">Bitte die Grammzahl jedes Lebensmittels prüfen – Schätzungen sind nie exakt.</p>
            <div className="space-y-2">
              {rows.map((r, i) => {
                const p = portionFor(r.candidate, r.grams);
                return (
                  <div key={`${r.candidate.id}-${i}`} className="rounded-xl bg-surface-2 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{r.candidate.name}</span>
                      <button
                        type="button"
                        className="size-7 text-subtle"
                        aria-label="Entfernen"
                        onClick={() => setRows((prev) => (prev ? prev.filter((_, j) => j !== i) : prev))}
                      >
                        <X className="mx-auto size-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        className="h-10 w-24 rounded-lg bg-surface px-3 text-sm font-semibold tabular-nums shadow-[var(--shadow-border)] outline-none"
                        value={r.grams || ""}
                        placeholder="g"
                        onChange={(e) => {
                          const g = Number(e.target.value.replace(",", "."));
                          setRows((prev) =>
                            prev ? prev.map((x, j) => (j === i ? { ...x, grams: Number.isFinite(g) && g > 0 ? g : 0 } : x)) : prev,
                          );
                        }}
                      />
                      <span className="text-xs text-muted">g</span>
                      <span className="ml-auto text-xs text-muted tabular-nums">
                        {r.grams > 0 ? `${fmt(p.kcal)} kcal · P ${fmt(p.protein, 1)}` : "Menge fehlt"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <Button className="mt-3 w-full" size="lg" disabled={!rows.length || rows.some((r) => r.grams <= 0)} onClick={confirmRows}>
              Alles eintragen
            </Button>
          </DialogContent>
        ) : null}
      </Dialog>

      {/* Freitext */}
      <Dialog open={textOpen} onOpenChange={setTextOpen}>
        <DialogContent title="Was hast du gegessen?">
          <Textarea
            rows={3}
            placeholder="z. B. 2 Eier, 200 g Hähnchenbrust und 150 g Reis"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="mt-2 text-xs text-muted">Mengen wie „200 g“, „2 Stück“, „1 EL“ werden erkannt. Fehlende Mengen fragen wir ab.</p>
          <Button className="mt-3 w-full" onClick={analyzeText} disabled={busy === "text" || !text.trim()}>
            {busy === "text" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Erkennen
          </Button>
        </DialogContent>
      </Dialog>

      {/* Barcode manuell (Web) */}
      <Dialog open={codeOpen} onOpenChange={setCodeOpen}>
        <DialogContent title="Barcode eingeben">
          <Input inputMode="numeric" placeholder="EAN, z. B. 4008400401621" value={manualCode} onChange={(e) => setManualCode(e.target.value)} />
          <Button
            className="mt-3 w-full"
            disabled={manualCode.replace(/\D/g, "").length < 8}
            onClick={async () => {
              setCodeOpen(false);
              await handleBarcode(manualCode);
              setManualCode("");
            }}
          >
            Produkt suchen
          </Button>
        </DialogContent>
      </Dialog>

      {/* Eigenes Lebensmittel */}
      <Dialog open={customOpen} onOpenChange={setCustomOpen}>
        {customOpen ? (
          <CustomFoodDialog
            initialName={query.trim()}
            onSave={(c) => {
              addCustomFood(c);
              setCustomOpen(false);
              setSelected({ candidate: c });
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

function ActionButton({ icon, label, onClick, busy, hint }: { icon: React.ReactNode; label: string; onClick: () => void; busy?: boolean; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="tap card flex h-20 flex-col items-center justify-center gap-1.5 text-xs font-semibold transition-transform active:scale-[0.97] disabled:opacity-60"
    >
      <span className="text-primary">{busy ? <Loader2 className="size-5 animate-spin" /> : icon}</span>
      {label}
      {hint ? <span className="-mt-1 text-[10px] font-normal text-subtle">{hint}</span> : null}
    </button>
  );
}

function CandidateRow({ c, onClick }: { c: FoodCandidate; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-surface-2"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{c.name}</p>
        <p className="truncate text-[11px] text-muted">
          {c.brand ? `${c.brand} · ` : ""}
          {SOURCE_LABEL[c.source]} · P {fmt(c.protein, 1)} · KH {fmt(c.carbs, 1)} · F {fmt(c.fat, 1)}
        </p>
      </div>
      <span className="shrink-0 text-xs text-muted tabular-nums">{fmt(c.kcal)} kcal/100 g</span>
    </button>
  );
}

function CustomFoodDialog({ initialName, onSave }: { initialName: string; onSave: (c: FoodCandidate) => void }) {
  const [name, setName] = useState(initialName);
  const [vals, setVals] = useState({ kcal: "", protein: "", carbs: "", fat: "", piece: "" });
  const n = (v: string) => Number(v.replace(",", ".")) || 0;
  const valid = name.trim().length > 1 && n(vals.kcal) > 0;
  return (
    <DialogContent title="Eigenes Lebensmittel">
      <div className="flex flex-col gap-3">
        <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <p className="text-xs text-muted">Nährwerte pro 100 g (stehen auf der Verpackung)</p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["kcal", "Kalorien (kcal)"],
              ["protein", "Protein (g)"],
              ["carbs", "Kohlenhydrate (g)"],
              ["fat", "Fett (g)"],
              ["piece", "1 Stück = g (optional)"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex flex-col gap-1 text-[11px] text-muted">
              {label}
              <Input inputMode="decimal" type="number" value={vals[k]} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} />
            </label>
          ))}
        </div>
        <Button
          disabled={!valid}
          onClick={() =>
            onSave({
              id: uid("custom"),
              source: "custom",
              name: name.trim(),
              aliases: [],
              kcal: n(vals.kcal),
              protein: n(vals.protein),
              carbs: n(vals.carbs),
              fat: n(vals.fat),
              ...(n(vals.piece) > 0 ? { pieceGrams: n(vals.piece) } : {}),
            })
          }
        >
          Speichern & Menge eingeben
        </Button>
      </div>
    </DialogContent>
  );
}
