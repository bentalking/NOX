import { Check, Copy, Pencil, Plus, SlidersHorizontal, Sparkles, Trash2, Trophy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WEEKDAYS } from "@/lib/date";
import { countCompletedSets, setKey } from "@/lib/macros";
import { useAppStore } from "@/lib/store";
import type { Exercise, WorkoutDay } from "@/lib/types";
import { PlanConfigDialog, planSummary } from "@/components/plan-config";
import { SavedPlansCard } from "@/components/saved-plans";
import { PageHeader } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { hapticTap } from "@/lib/platform";
import { rewardSet, rewardWorkout } from "@/lib/rewards";

type Props = { date: string; weekday: number };

export function PlanView({ date, weekday }: Props) {
  const plan = useAppStore((s) => s.plan);
  const log = useAppStore((s) => s.logs[date]);
  const dayTemplates = useAppStore((s) => s.dayTemplates);
  const toggleSet = useAppStore((s) => s.toggleSet);
  const updateExercise = useAppStore((s) => s.updateExercise);
  const addExercise = useAppStore((s) => s.addExercise);
  const removeExercise = useAppStore((s) => s.removeExercise);
  const updateDay = useAppStore((s) => s.updateDay);
  const saveDayAsTemplate = useAppStore((s) => s.saveDayAsTemplate);
  const applyTemplateToDay = useAppStore((s) => s.applyTemplateToDay);
  const removeTemplate = useAppStore((s) => s.removeTemplate);
  const copyDayToDay = useAppStore((s) => s.copyDayToDay);
  const [selected, setSelected] = useState(weekday);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [dayOpen, setDayOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const planConfig = useAppStore((s) => s.planConfig);
  const setWorkoutDone = useAppStore((s) => s.setWorkoutDone);

  const day: WorkoutDay | undefined = plan.find((d) => d.weekday === selected) ?? plan[0];
  const isToday = selected === weekday;
  const dayLog = log ?? { date, foods: [], completedSets: {} };
  const exercises = day?.exercises ?? [];
  const totalSets = exercises.reduce((n, e) => n + e.sets, 0);
  const doneSets = exercises.reduce(
    (n, e) => n + countCompletedSets(isToday ? dayLog : { date, foods: [], completedSets: {} }, e.id, e.sets),
    0,
  );
  const canCopy = Boolean(day && !day.rest && exercises.length > 0);
  const workoutDone = Boolean(isToday && dayLog.workoutDone);

  function finishWorkout() {
    if (!day) return;
    setWorkoutDone(date, true);
    rewardWorkout(date, day.name);
  }

  if (!day) return null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={isToday ? "Trainingsplan · Heute" : "Trainingsplan"}
        title={day.name}
        right={
          <Button size="icon-sm" variant="secondary" onClick={() => setConfigOpen(true)} aria-label="Plan konfigurieren">
            <SlidersHorizontal className="size-4" />
          </Button>
        }
      />

      {planConfig ? (
        <button
          type="button"
          onClick={() => setConfigOpen(true)}
          className="tap -mt-2 truncate text-left text-xs text-muted"
        >
          {planSummary(planConfig)} · <span className="text-primary">ändern</span>
        </button>
      ) : (
        <div className="card flex items-center gap-3 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-fg">
            <Sparkles className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Plan in 30 Sekunden konfigurieren</p>
            <p className="text-xs text-muted">Ziel, Tage, Split & Equipment wählen · +50 XP</p>
          </div>
          <Button size="sm" onClick={() => setConfigOpen(true)}>
            Start
          </Button>
        </div>
      )}

      <SavedPlansCard />

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {WEEKDAYS.map((w) => {
          const d = plan.find((p) => p.weekday === w.id);
          const active = selected === w.id;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => setSelected(w.id)}
              className={`flex min-w-11 flex-col items-center rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? "bg-primary text-primary-fg"
                  : w.id === weekday
                    ? "bg-surface-2 text-fg"
                    : "bg-surface text-muted"
              }`}
            >
              <span>{w.short}</span>
              <span className="mt-0.5 text-[10px] opacity-80">
                {d?.rest ? "—" : d?.name.slice(0, 4) ?? "—"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" onClick={() => setDayOpen(true)}>
          <Pencil className="size-3.5" />
          Bearbeiten
        </Button>
        {canCopy ? (
          <Button size="sm" variant="secondary" onClick={() => setCopyOpen(true)}>
            <Copy className="size-3.5" />
            Kopieren auf…
          </Button>
        ) : null}
      </div>

      {dayTemplates.length > 0 ? (
        <div className="card p-3">
          <p className="mb-2 text-xs font-medium text-muted">Gespeicherte Vorlagen</p>
          <div className="flex flex-wrap gap-2">
            {dayTemplates.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-1 rounded-full bg-surface-2 pl-3 pr-1"
              >
                <button
                  type="button"
                  className="py-2 text-sm font-medium"
                  onClick={() => {
                    applyTemplateToDay(t.id, day.id);
                    toast.success(`„${t.name}“ geladen`);
                  }}
                >
                  {t.name}
                </button>
                <button
                  type="button"
                  className="size-8 text-subtle hover:text-danger"
                  aria-label="Löschen"
                  onClick={() => {
                    removeTemplate(t.id);
                    toast.success("Vorlage entfernt");
                  }}
                >
                  <Trash2 className="mx-auto size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {day.rest ? (
        <div className="card px-4 py-8 text-center">
          <p className="font-heading text-lg font-semibold">Ruhetag</p>
          <p className="mt-1 text-sm text-muted">
            Übungen hinzufügen oder eine Vorlage tippen.
          </p>
          <Button className="mt-4" onClick={() => addExercise(day.id)}>
            <Plus className="size-4" />
            Übung hinzufügen
          </Button>
        </div>
      ) : (
        <>
          {isToday ? (
            <div className="card p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold">{workoutDone ? "Training abgeschlossen 🎉" : "Heutiger Fortschritt"}</span>
                <span className="text-xs text-muted tabular-nums">
                  {doneSets}/{totalSets} Sätze
                </span>
              </div>
              <ProgressBar value={totalSets ? doneSets / totalSets : 0} shine={workoutDone} className="mt-2.5" />
              {!workoutDone ? (
                <Button className="mt-3 w-full" variant={doneSets > 0 ? "default" : "secondary"} onClick={finishWorkout} disabled={doneSets === 0}>
                  <Trophy className="size-4" /> Training abschließen · +60 XP
                </Button>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-muted">
              Gewichte anpassen. Abhaken geht am Trainingstag.
            </p>
          )}
          <ul className="flex flex-col gap-3">
            {day.exercises.map((ex) => (
              <ExerciseCard
                key={ex.id}
                exercise={ex}
                interactive={isToday}
                completed={dayLog.completedSets}
                onToggle={(i) => {
                  void hapticTap();
                  const wasOn = Boolean(dayLog.completedSets[setKey(ex.id, i)]);
                  toggleSet(date, ex.id, i);
                  if (!wasOn) rewardSet(date, setKey(ex.id, i));
                }}
                onWeight={(kg) => updateExercise(day.id, ex.id, { weightKg: kg })}
                onEdit={() => setEditing(ex)}
              />
            ))}
          </ul>
          <Button variant="secondary" onClick={() => addExercise(day.id)}>
            <Plus className="size-4" />
            Übung hinzufügen
          </Button>
        </>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        {editing ? (
          <ExerciseDialog
            exercise={editing}
            onSave={(patch) => {
              updateExercise(day.id, editing.id, patch);
              setEditing(null);
            }}
            onDelete={() => {
              removeExercise(day.id, editing.id);
              setEditing(null);
            }}
          />
        ) : null}
      </Dialog>

      <Dialog open={dayOpen} onOpenChange={setDayOpen}>
        <DayDialog
          day={day}
          onSave={(patch) => {
            updateDay(day.id, patch);
            setDayOpen(false);
          }}
        />
      </Dialog>

      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        {configOpen ? <PlanConfigDialog onDone={() => setConfigOpen(false)} /> : null}
      </Dialog>

      <Dialog open={copyOpen} onOpenChange={setCopyOpen}>
        <DialogContent title="Wohin kopieren?">
          <p className="text-sm text-muted">
            <strong className="text-fg">{day.name}</strong> ({day.exercises.length}{" "}
            Übungen) auf einen anderen Tag legen oder als Vorlage speichern.
          </p>
          <div className="mt-3 flex flex-col gap-1.5">
            {WEEKDAYS.filter((w) => w.id !== selected).map((w) => {
              const target = plan.find((p) => p.weekday === w.id);
              return (
                <button
                  key={w.id}
                  type="button"
                  className="flex h-11 items-center justify-between rounded-lg bg-surface-2 px-3.5 text-sm active:scale-[0.98]"
                  onClick={() => {
                    if (!target) return;
                    copyDayToDay(day.id, target.id);
                    setCopyOpen(false);
                    setSelected(w.id);
                    toast.success(`Nach ${w.label} kopiert`);
                  }}
                >
                  <span>
                    {w.label}
                    {target?.name ? ` · ${target.name}` : ""}
                  </span>
                  <Copy className="size-3.5 text-muted" />
                </button>
              );
            })}
          </div>
          <Button
            className="mt-3 w-full"
            variant="secondary"
            onClick={() => {
              saveDayAsTemplate(day.id, day.name);
              setCopyOpen(false);
              toast.success(`Vorlage „${day.name}“ gespeichert`);
            }}
          >
            Als Vorlage speichern
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ExerciseCard({
  exercise,
  interactive,
  completed,
  onToggle,
  onWeight,
  onEdit,
}: {
  exercise: Exercise;
  interactive: boolean;
  completed: Record<string, boolean>;
  onToggle: (i: number) => void;
  onWeight: (kg: number) => void;
  onEdit: () => void;
}) {
  return (
    <li className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{exercise.name}</p>
          <p className="mt-0.5 text-xs text-muted">
            {exercise.sets} Sätze × {exercise.reps}
            {exercise.notes ? ` · ${exercise.notes}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="relative size-9 rounded-sm text-subtle hover:bg-surface-2 hover:text-fg after:absolute after:inset-[-4px]"
          aria-label="Übung bearbeiten"
        >
          <Pencil className="mx-auto size-4" />
        </button>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Label htmlFor={`w-${exercise.id}`} className="shrink-0">
          kg
        </Label>
        <WeightInput id={`w-${exercise.id}`} value={exercise.weightKg} onChange={onWeight} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {Array.from({ length: exercise.sets }).map((_, i) => {
          const on = Boolean(completed[setKey(exercise.id, i)]);
          return (
            <button
              key={i}
              type="button"
              disabled={!interactive}
              onClick={() => onToggle(i)}
              className={`h-11 min-w-11 rounded-md text-sm font-semibold tabular-nums transition-colors ${
                on ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted"
              } disabled:opacity-50`}
            >
              {on ? <Check className="mx-auto size-4" /> : i + 1}
            </button>
          );
        })}
      </div>
    </li>
  );
}

function ExerciseDialog({
  exercise,
  onSave,
  onDelete,
}: {
  exercise: Exercise;
  onSave: (patch: Partial<Exercise>) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(exercise.name);
  const [sets, setSets] = useState(String(exercise.sets));
  const [reps, setReps] = useState(exercise.reps);
  const [weightKg, setWeightKg] = useState(formatKg(exercise.weightKg));
  const [notes, setNotes] = useState(exercise.notes);

  return (
    <DialogContent title="Übung">
      <div className="flex flex-col gap-3">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Sätze">
            <Input type="number" min={1} max={12} value={sets} onChange={(e) => setSets(e.target.value)} />
          </Field>
          <Field label="Wdh.">
            <Input value={reps} onChange={(e) => setReps(e.target.value)} />
          </Field>
          <Field label="kg">
            <Input type="text" inputMode="decimal" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
          </Field>
        </div>
        <Field label="Notiz">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="optional" />
        </Field>
        <div className="mt-2 flex gap-2">
          <Button
            className="flex-1"
            onClick={() =>
              onSave({
                name: name.trim() || exercise.name,
                sets: Math.min(12, Math.max(1, Number(sets) || 1)),
                reps: reps.trim() || "10",
                weightKg: parseKg(weightKg),
                notes: notes.trim(),
              })
            }
          >
            Speichern
          </Button>
          <Button variant="danger" size="icon" onClick={onDelete} aria-label="Löschen">
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

function DayDialog({
  day,
  onSave,
}: {
  day: WorkoutDay;
  onSave: (patch: Partial<WorkoutDay>) => void;
}) {
  const [name, setName] = useState(day.name);
  const [rest, setRest] = useState(day.rest);
  return (
    <DialogContent title="Trainingstag">
      <div className="flex flex-col gap-3">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <button
          type="button"
          onClick={() => setRest((v) => !v)}
          className="flex h-11 items-center justify-between rounded-md bg-surface-2 px-3.5 text-sm"
        >
          <span>Ruhetag</span>
          <span className={rest ? "text-primary" : "text-muted"}>{rest ? "Ja" : "Nein"}</span>
        </button>
        <Button
          className="mt-2"
          onClick={() =>
            onSave({ name: name.trim() || day.name, rest, exercises: rest ? [] : day.exercises })
          }
        >
          Speichern
        </Button>
      </div>
    </DialogContent>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
    </label>
  );
}

/** Gewicht mit Dezimalkomma: „34,5“ und „34.5“ werden akzeptiert, Anzeige mit Komma */
function parseKg(text: string): number {
  const n = Number(String(text).trim().replace(/\s|kg/gi, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
const formatKg = (kg: number) => (kg ? String(kg).replace(".", ",") : "0");

function WeightInput({ id, value, onChange }: { id: string; value: number; onChange: (kg: number) => void }) {
  const [draft, setDraft] = useState(formatKg(value));
  const [focused, setFocused] = useState(false);
  const shown = focused ? draft : formatKg(value);
  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      value={shown}
      onFocus={() => {
        setDraft(formatKg(value));
        setFocused(true);
      }}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        setDraft(e.target.value);
        if (/^\s*\d*([.,]\d*)?\s*$/.test(e.target.value)) onChange(parseKg(e.target.value));
      }}
      className="h-10 max-w-28 tabular-nums"
    />
  );
}
