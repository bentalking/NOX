import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogContent } from "@/components/ui/dialog";
import { type FoodCandidate, portionFor, SOURCE_LABEL } from "@/lib/food-search";
import type { MealType } from "@/lib/types";
import { cn, fmt } from "@/lib/utils";

export const MEALS: { id: MealType; label: string }[] = [
  { id: "breakfast", label: "Frühstück" },
  { id: "lunch", label: "Mittag" },
  { id: "dinner", label: "Abend" },
  { id: "snack", label: "Snack" },
];

export function defaultMeal(now = new Date()): MealType {
  const h = now.getHours();
  if (h < 11) return "breakfast";
  if (h < 15) return "lunch";
  if (h < 21) return "dinner";
  return "snack";
}

/** Fragt IMMER die exakte Grammzahl ab und berechnet live die Nährwerte. */
export function PortionSheet({
  candidate,
  initialGrams,
  onConfirm,
}: {
  candidate: FoodCandidate;
  initialGrams?: number;
  onConfirm: (grams: number, meal: MealType) => void;
}) {
  const [gramsText, setGramsText] = useState(initialGrams ? String(initialGrams) : "");
  const [meal, setMeal] = useState<MealType>(defaultMeal());
  const inputRef = useRef<HTMLInputElement>(null);
  const grams = Number(gramsText.replace(",", "."));
  const valid = Number.isFinite(grams) && grams > 0 && grams <= 5000;
  const p = portionFor(candidate, valid ? grams : 0);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(t);
  }, []);

  const chips: { label: string; g: number }[] = [];
  if (candidate.pieceGrams) chips.push({ label: `1 Stück · ${candidate.pieceGrams} g`, g: candidate.pieceGrams });
  if (candidate.pieceGrams) chips.push({ label: `2 Stück`, g: candidate.pieceGrams * 2 });
  if (candidate.servingGrams) chips.push({ label: `Portion · ${candidate.servingGrams} g`, g: candidate.servingGrams });
  for (const g of [50, 100, 150, 200, 250]) chips.push({ label: `${g} g`, g });

  return (
    <DialogContent title={candidate.name}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {candidate.brand ? <span className="rounded-full bg-surface-2 px-2 py-0.5">{candidate.brand}</span> : null}
          <span className="rounded-full bg-surface-2 px-2 py-0.5">{SOURCE_LABEL[candidate.source]}</span>
          <span>
            pro 100 g: {fmt(candidate.kcal)} kcal · P {fmt(candidate.protein, 1)} · KH {fmt(candidate.carbs, 1)} · F{" "}
            {fmt(candidate.fat, 1)}
          </span>
        </div>

        <div>
          <label htmlFor="portion-grams" className="text-sm font-semibold">
            Wie viel Gramm genau?
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              ref={inputRef}
              id="portion-grams"
              type="number"
              inputMode="decimal"
              min={0}
              step={1}
              placeholder="z. B. 150"
              value={gramsText}
              onChange={(e) => setGramsText(e.target.value)}
              className="h-14 w-full rounded-xl bg-surface-2 px-4 font-heading text-2xl font-semibold tabular-nums shadow-[var(--shadow-border)] outline-none focus-visible:shadow-[0_0_0_2px_var(--color-primary)]"
            />
            <span className="text-lg font-semibold text-muted">g</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => setGramsText(String(c.g))}
                className={cn(
                  "tap rounded-full px-3 py-1.5 text-xs font-medium shadow-[var(--shadow-border)]",
                  grams === c.g ? "bg-primary text-primary-fg" : "bg-surface-2",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          {[
            { l: "kcal", v: fmt(p.kcal) },
            { l: "Protein", v: `${fmt(p.protein, 1)} g` },
            { l: "Kohlenh.", v: `${fmt(p.carbs, 1)} g` },
            { l: "Fett", v: `${fmt(p.fat, 1)} g` },
          ].map((x) => (
            <div key={x.l} className="rounded-xl bg-surface-2 px-1 py-2.5">
              <p className="font-heading text-base font-semibold tabular-nums">{valid ? x.v : "–"}</p>
              <p className="text-[10px] text-muted">{x.l}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {MEALS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMeal(m.id)}
              className={cn(
                "tap h-9 rounded-lg text-xs font-semibold",
                meal === m.id ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted",
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <Button size="lg" disabled={!valid} onClick={() => onConfirm(grams, meal)}>
          <Check className="size-4" /> {valid ? `${fmt(grams)} g eintragen` : "Menge eingeben"}
        </Button>
      </div>
    </DialogContent>
  );
}
