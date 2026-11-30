import { Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogContent } from "@/components/ui/dialog";
import { WEEKDAYS } from "@/lib/date";
import {
  DEFAULT_DAYS,
  EQUIPMENT_LABEL,
  generatePlan,
  GOAL_LABEL,
  LEVEL_LABEL,
  recommendSplit,
  SPLIT_LABEL,
} from "@/lib/plan-generator";
import { rewardPlanConfigured } from "@/lib/rewards";
import { useAppStore } from "@/lib/store";
import type { PlanConfig, PlanEquipment, PlanGoal, PlanLevel, PlanSplit } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEFAULT_CONFIG: PlanConfig = {
  goal: "muscle",
  daysPerWeek: 3,
  trainingDays: DEFAULT_DAYS[3],
  split: "fullbody",
  level: "beginner",
  equipment: "gym",
  sessionMinutes: 60,
  updatedAt: 0,
};

function Chips<T extends string | number>({
  value,
  options,
  onChange,
  cols = 2,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  cols?: number;
}) {
  return (
    <div className={cn("grid gap-1.5", cols === 2 ? "grid-cols-2" : cols === 3 ? "grid-cols-3" : "grid-cols-4")}>
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn(
            "tap h-11 rounded-xl px-2 text-xs font-semibold shadow-[var(--shadow-border)] transition-colors",
            value === o.id ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function entries<K extends string>(rec: Record<K, string>) {
  return (Object.keys(rec) as K[]).map((id) => ({ id, label: rec[id] }));
}

/** Plan-Konfigurator: Ziel, Tage, Split, Level, Equipment, Dauer → fertiger Wochenplan */
export function PlanConfigDialog({ onDone }: { onDone: () => void }) {
  const existing = useAppStore((s) => s.planConfig);
  const plan = useAppStore((s) => s.plan);
  const setPlan = useAppStore((s) => s.setPlan);
  const setPlanConfig = useAppStore((s) => s.setPlanConfig);
  const [cfg, setCfg] = useState<PlanConfig>(existing ?? DEFAULT_CONFIG);
  const [step, setStep] = useState(0);

  const patch = (p: Partial<PlanConfig>) => setCfg((c) => ({ ...c, ...p }));

  const steps = [
    {
      title: "Was ist dein Ziel?",
      body: <Chips<PlanGoal> value={cfg.goal} options={entries(GOAL_LABEL)} onChange={(goal) => patch({ goal })} />,
    },
    {
      title: "Wie oft pro Woche?",
      body: (
        <div className="flex flex-col gap-3">
          <Chips<number>
            cols={4}
            value={cfg.daysPerWeek}
            options={[2, 3, 4, 5, 6].map((n) => ({ id: n, label: `${n}×` }))}
            onChange={(n) => patch({ daysPerWeek: n, trainingDays: DEFAULT_DAYS[n], split: recommendSplit(n) })}
          />
          <p className="text-xs text-muted">An welchen Tagen? (antippen zum Ändern)</p>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((w) => {
              const on = cfg.trainingDays.includes(w.id);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    const days = on ? cfg.trainingDays.filter((d) => d !== w.id) : [...cfg.trainingDays, w.id];
                    if (days.length === 0) return;
                    patch({ trainingDays: days, daysPerWeek: days.length });
                  }}
                  className={cn(
                    "tap h-10 rounded-lg text-xs font-semibold",
                    on ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted",
                  )}
                >
                  {w.short}
                </button>
              );
            })}
          </div>
        </div>
      ),
    },
    {
      title: "Welcher Split?",
      body: (
        <div className="flex flex-col gap-2">
          <Chips<PlanSplit> value={cfg.split} options={entries(SPLIT_LABEL)} onChange={(split) => patch({ split })} />
          <p className="text-xs text-muted">Empfehlung für {cfg.daysPerWeek}×/Woche: {SPLIT_LABEL[recommendSplit(cfg.daysPerWeek)]}</p>
        </div>
      ),
    },
    {
      title: "Erfahrung & Ausrüstung",
      body: (
        <div className="flex flex-col gap-3">
          <Chips<PlanLevel> cols={3} value={cfg.level} options={entries(LEVEL_LABEL)} onChange={(level) => patch({ level })} />
          <Chips<PlanEquipment> cols={3} value={cfg.equipment} options={entries(EQUIPMENT_LABEL)} onChange={(equipment) => patch({ equipment })} />
          <p className="text-xs text-muted">Dauer pro Einheit</p>
          <Chips<number>
            cols={4}
            value={cfg.sessionMinutes}
            options={[30, 45, 60, 75].map((m) => ({ id: m, label: `${m} min` }))}
            onChange={(sessionMinutes) => patch({ sessionMinutes })}
          />
        </div>
      ),
    },
  ];

  const last = step === steps.length - 1;

  return (
    <DialogContent title="Plan konfigurieren">
      <div className="mb-4 flex gap-1">
        {steps.map((_, i) => (
          <div key={i} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-surface-2")} />
        ))}
      </div>
      <p className="mb-3 font-heading text-lg font-semibold">{steps[step].title}</p>
      {steps[step].body}
      <div className="mt-5 flex gap-2">
        {step > 0 ? (
          <Button variant="secondary" className="flex-1" onClick={() => setStep((s) => s - 1)}>
            Zurück
          </Button>
        ) : null}
        <Button
          className="flex-1"
          onClick={() => {
            if (!last) {
              setStep((s) => s + 1);
              return;
            }
            const final = { ...cfg, updatedAt: Date.now() };
            setPlan(generatePlan(final, plan));
            setPlanConfig(final);
            rewardPlanConfigured();
            toast.success("Dein Plan ist fertig!");
            onDone();
          }}
        >
          {last ? (
            <>
              <Sparkles className="size-4" /> Plan erstellen
            </>
          ) : (
            "Weiter"
          )}
        </Button>
      </div>
      {last && existing ? (
        <p className="mt-2 text-center text-[11px] text-subtle">Achtung: Überschreibt die Übungen deines aktuellen Plans.</p>
      ) : null}
    </DialogContent>
  );
}

export function planSummary(cfg: PlanConfig) {
  return `${GOAL_LABEL[cfg.goal]} · ${cfg.daysPerWeek}×/Woche · ${SPLIT_LABEL[cfg.split]} · ${EQUIPMENT_LABEL[cfg.equipment]}`;
}
