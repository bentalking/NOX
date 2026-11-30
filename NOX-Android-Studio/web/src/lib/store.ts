import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_PLAN, DEFAULT_PROFILE } from "@/lib/defaults";
import { pruneDateKeys, todayKey } from "@/lib/date";
import type { FoodCandidate } from "@/lib/food-search";
import type {
  DayLog,
  PlanConfig,
  DayTemplate,
  Exercise,
  FoodEntry,
  NoxBackup,
  Profile,
  SavedBackup,
  SavedPlan,
  WorkoutDay,
} from "@/lib/types";
import {
  STATE_VERSION,
  STORE_KEY,
  isDefaultPlan,
  makeSavedPlan,
  mergeSavedPlans,
  mergeTemplates,
  migratePersisted,
  normalizePlan,
  normalizeSavedPlans,
  normalizeTemplates,
  parseImport,
  planFingerprint,
  suggestPlanName,
} from "@/lib/plan-migrate";
import { uid } from "@/lib/utils";

type AppState = {
  profile: Profile;
  plan: WorkoutDay[];
  logs: Record<string, DayLog>;
  dayTemplates: DayTemplate[];
  savedBackups: SavedBackup[];
  /** „Meine Splits“: benannte Wochenpläne, überleben jedes Update (Migration in plan-migrate.ts) */
  savedPlans: SavedPlan[];
  installDismissed: boolean;
  deepseekKey: string;
  customFoods: FoodCandidate[];
  recentFoods: FoodCandidate[];
  planConfig: PlanConfig | null;
  onboarded: boolean;
  addCustomFood: (food: FoodCandidate) => void;
  removeCustomFood: (id: string) => void;
  pushRecentFood: (food: FoodCandidate) => void;
  setPlanConfig: (config: PlanConfig) => void;
  setOnboarded: (v: boolean) => void;
  updateProfile: (patch: Partial<Profile>) => void;
  setDeepseekKey: (key: string) => void;
  setPlan: (plan: WorkoutDay[]) => void;
  updateDay: (dayId: string, patch: Partial<WorkoutDay>) => void;
  addExercise: (dayId: string, exercise?: Partial<Exercise>) => void;
  updateExercise: (dayId: string, exerciseId: string, patch: Partial<Exercise>) => void;
  removeExercise: (dayId: string, exerciseId: string) => void;
  ensureLog: (date: string) => DayLog;
  addFood: (date: string, food: Omit<FoodEntry, "id" | "createdAt">) => void;
  removeFood: (date: string, foodId: string) => void;
  toggleSet: (date: string, exerciseId: string, setIndex: number) => void;
  setWorkoutDone: (date: string, done: boolean) => void;
  logBodyWeight: (date: string, kg: number) => void;
  dismissInstall: () => void;
  resetToday: (date: string) => void;
  saveDayAsTemplate: (dayId: string, name?: string) => void;
  applyTemplateToDay: (templateId: string, dayId: string) => void;
  removeTemplate: (templateId: string) => void;
  copyDayToDay: (fromDayId: string, toDayId: string) => void;
  exportBackup: () => NoxBackup;
  importBackup: (data: NoxBackup, opts?: { includeKey?: boolean }) => void;
  saveNamedBackup: (name: string) => void;
  restoreNamedBackup: (id: string) => void;
  removeNamedBackup: (id: string) => void;
  renameNamedBackup: (id: string, name: string) => void;
  saveCurrentPlan: (name: string) => SavedPlan | null;
  applySavedPlan: (id: string) => void;
  removeSavedPlan: (id: string) => void;
  renameSavedPlan: (id: string, name: string) => void;
  /** Datei/Text-Import (alle bisherigen NOX-Exportformate) – entdoppelt, nichts wird überschrieben */
  importData: (text: string) => { plans: number; templates: number; applied: string | null };
};

function emptyLog(date: string): DayLog {
  return { date, foods: [], completedSets: {} };
}

function pruneLogs(logs: Record<string, DayLog>): Record<string, DayLog> {
  const keep = pruneDateKeys(Object.keys(logs));
  const next: Record<string, DayLog> = {};
  for (const key of keep) {
    const log = logs[key];
    if (log) next[key] = log;
  }
  return next;
}

function migrateProfile(raw: Partial<Profile> | undefined): Profile {
  return {
    ...DEFAULT_PROFILE,
    ...(raw ?? {}),
    accent: raw?.accent ?? DEFAULT_PROFILE.accent,
    theme: raw?.theme === "light" ? "light" : "dark",
  };
}

function cloneExercises(exercises: Exercise[]): Exercise[] {
  return exercises.map((e) => ({ ...e, id: uid("ex") }));
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      profile: DEFAULT_PROFILE,
      plan: DEFAULT_PLAN,
      logs: {},
      dayTemplates: [],
      savedBackups: [],
      savedPlans: [],
      installDismissed: true,
      deepseekKey: "",
      customFoods: [],
      recentFoods: [],
      planConfig: null,
      onboarded: false,
      addCustomFood: (food) =>
        set((s) => ({ customFoods: [food, ...s.customFoods.filter((f) => f.id !== food.id)].slice(0, 300) })),
      removeCustomFood: (id) => set((s) => ({ customFoods: s.customFoods.filter((f) => f.id !== id) })),
      pushRecentFood: (food) =>
        set((s) => ({
          recentFoods: [food, ...s.recentFoods.filter((f) => f.id !== food.id && f.name !== food.name)].slice(0, 24),
        })),
      setPlanConfig: (config) => set({ planConfig: config }),
      setOnboarded: (v) => set({ onboarded: v }),
      updateProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      setDeepseekKey: (key) => set({ deepseekKey: key }),
      setPlan: (plan) =>
        set((s) => {
          // eigener Plan wird vor dem Ersetzen automatisch in „Meine Splits“ gesichert (nie verloren)
          if (!isDefaultPlan(s.plan) && planFingerprint(s.plan) !== planFingerprint(plan)) {
            const { plans } = mergeSavedPlans(s.savedPlans, [makeSavedPlan(s.plan, suggestPlanName(s.plan), "auto")]);
            return { plan, savedPlans: plans };
          }
          return { plan };
        }),
      updateDay: (dayId, patch) =>
        set((s) => ({ plan: s.plan.map((d) => (d.id === dayId ? { ...d, ...patch } : d)) })),
      addExercise: (dayId, exercise) =>
        set((s) => ({
          plan: s.plan.map((d) =>
            d.id === dayId
              ? {
                  ...d,
                  rest: false,
                  exercises: [
                    ...d.exercises,
                    {
                      id: uid("ex"),
                      name: exercise?.name ?? "Neue Übung",
                      sets: exercise?.sets ?? 3,
                      reps: exercise?.reps ?? "10",
                      weightKg: exercise?.weightKg ?? 0,
                      notes: exercise?.notes ?? "",
                    },
                  ],
                }
              : d,
          ),
        })),
      updateExercise: (dayId, exerciseId, patch) =>
        set((s) => ({
          plan: s.plan.map((d) =>
            d.id === dayId
              ? { ...d, exercises: d.exercises.map((e) => (e.id === exerciseId ? { ...e, ...patch } : e)) }
              : d,
          ),
        })),
      removeExercise: (dayId, exerciseId) =>
        set((s) => ({
          plan: s.plan.map((d) =>
            d.id === dayId ? { ...d, exercises: d.exercises.filter((e) => e.id !== exerciseId) } : d,
          ),
        })),
      ensureLog: (date) => {
        const existing = get().logs[date];
        if (existing) return existing;
        const log = emptyLog(date);
        set((s) => ({ logs: pruneLogs({ ...s.logs, [date]: log }) }));
        return log;
      },
      addFood: (date, food) =>
        set((s) => {
          const log = s.logs[date] ?? emptyLog(date);
          const entry: FoodEntry = { ...food, id: uid("food"), createdAt: Date.now() };
          return { logs: pruneLogs({ ...s.logs, [date]: { ...log, foods: [entry, ...log.foods] } }) };
        }),
      removeFood: (date, foodId) =>
        set((s) => {
          const log = s.logs[date];
          if (!log) return s;
          return { logs: { ...s.logs, [date]: { ...log, foods: log.foods.filter((f) => f.id !== foodId) } } };
        }),
      toggleSet: (date, exerciseId, setIndex) =>
        set((s) => {
          const log = s.logs[date] ?? emptyLog(date);
          const key = `${exerciseId}:${setIndex}`;
          const completedSets = { ...log.completedSets };
          if (completedSets[key]) delete completedSets[key];
          else completedSets[key] = true;
          return { logs: pruneLogs({ ...s.logs, [date]: { ...log, completedSets } }) };
        }),
      setWorkoutDone: (date, done) =>
        set((s) => {
          const log = s.logs[date] ?? emptyLog(date);
          return { logs: pruneLogs({ ...s.logs, [date]: { ...log, workoutDone: done } }) };
        }),
      logBodyWeight: (date, kg) =>
        set((s) => {
          const log = s.logs[date] ?? emptyLog(date);
          return {
            logs: pruneLogs({ ...s.logs, [date]: { ...log, bodyWeightKg: kg } }),
            profile: { ...s.profile, weightKg: kg },
          };
        }),
      dismissInstall: () => set({ installDismissed: true }),
      resetToday: (date) => set((s) => ({ logs: { ...s.logs, [date]: emptyLog(date) } })),
      saveDayAsTemplate: (dayId, name) =>
        set((s) => {
          const day = s.plan.find((d) => d.id === dayId);
          if (!day || day.rest || day.exercises.length === 0) return s;
          const template: DayTemplate = {
            id: uid("tpl"),
            name: name?.trim() || day.name || "Vorlage",
            exercises: cloneExercises(day.exercises),
            createdAt: Date.now(),
          };
          return { dayTemplates: [template, ...s.dayTemplates] };
        }),
      applyTemplateToDay: (templateId, dayId) =>
        set((s) => {
          const tpl = s.dayTemplates.find((t) => t.id === templateId);
          if (!tpl) return s;
          return {
            plan: s.plan.map((d) =>
              d.id === dayId ? { ...d, rest: false, exercises: cloneExercises(tpl.exercises) } : d,
            ),
          };
        }),
      removeTemplate: (templateId) =>
        set((s) => ({ dayTemplates: s.dayTemplates.filter((t) => t.id !== templateId) })),
      copyDayToDay: (fromDayId, toDayId) =>
        set((s) => {
          const from = s.plan.find((d) => d.id === fromDayId);
          if (!from) return s;
          return {
            plan: s.plan.map((d) =>
              d.id === toDayId
                ? { ...d, rest: from.rest, name: from.name, exercises: cloneExercises(from.exercises) }
                : d,
            ),
          };
        }),
      exportBackup: () => {
        const s = get();
        return {
          version: 1 as const,
          exportedAt: new Date().toISOString(),
          profile: s.profile,
          plan: s.plan,
          logs: s.logs,
          dayTemplates: s.dayTemplates,
          savedPlans: s.savedPlans,
          // OpenAI-Key wird NIE exportiert (liegt nur im sicheren Gerätespeicher)
        };
      },
      importBackup: (data, _opts) => {
        if (!data || data.version !== 1) return;
        set((s) => {
          const plan = normalizePlan(data.plan) ?? s.plan;
          // aktuellen eigenen Plan + Splits aus dem Backup in „Meine Splits“ behalten (nichts geht verloren)
          const keep = isDefaultPlan(s.plan) ? [] : [makeSavedPlan(s.plan, suggestPlanName(s.plan), "auto")];
          const fromBackup = normalizeSavedPlans((data as { savedPlans?: unknown }).savedPlans);
          return {
            profile: migrateProfile(data.profile),
            plan,
            logs: data.logs && typeof data.logs === "object" ? data.logs : s.logs,
            dayTemplates: Array.isArray(data.dayTemplates) ? normalizeTemplates(data.dayTemplates) : s.dayTemplates,
            savedPlans: mergeSavedPlans(s.savedPlans, [...keep, ...fromBackup]).plans,
            deepseekKey: s.deepseekKey, // Keys aus Backups werden ignoriert
          };
        });
      },
      saveNamedBackup: (name) => {
        const data = get().exportBackup();
        const entry: SavedBackup = {
          id: uid("bak"),
          name: name.trim() || `Stand ${new Date().toLocaleString("de-DE")}`,
          createdAt: Date.now(),
          data,
        };
        set((s) => ({ savedBackups: [entry, ...s.savedBackups].slice(0, 30) }));
      },
      restoreNamedBackup: (id) => {
        const bak = get().savedBackups.find((b) => b.id === id);
        if (!bak) return;
        get().importBackup(bak.data);
      },
      removeNamedBackup: (id) =>
        set((s) => ({ savedBackups: s.savedBackups.filter((b) => b.id !== id) })),
      saveCurrentPlan: (name) => {
        const s = get();
        const fp = planFingerprint(s.plan);
        const existing = s.savedPlans.find((p) => p.fingerprint === fp);
        if (existing) {
          // gleicher Inhalt: nur Namen aktualisieren statt doppelt anlegen
          if (name.trim() && name.trim() !== existing.name) get().renameSavedPlan(existing.id, name);
          return get().savedPlans.find((p) => p.id === existing.id) ?? existing;
        }
        const entry = makeSavedPlan(s.plan, name, "user");
        set({ savedPlans: [entry, ...s.savedPlans] });
        return entry;
      },
      applySavedPlan: (id) => {
        const p = get().savedPlans.find((x) => x.id === id);
        if (!p) return;
        get().setPlan(p.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e })) })));
      },
      removeSavedPlan: (id) => set((s) => ({ savedPlans: s.savedPlans.filter((p) => p.id !== id) })),
      renameSavedPlan: (id, name) =>
        set((s) => ({
          savedPlans: s.savedPlans.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name, updatedAt: Date.now() } : p)),
        })),
      importData: (text) => {
        const res = parseImport(text);
        const s = get();
        const { plans, added } = mergeSavedPlans(s.savedPlans, res.plans);
        const templates = mergeTemplates(s.dayTemplates, res.templates);
        let applied: string | null = null;
        const patch: Partial<AppState> = { savedPlans: plans, dayTemplates: templates };
        // frische Installation (Standardplan): importierten Plan direkt aktiv setzen
        const first = res.plans[0];
        if (first && isDefaultPlan(s.plan)) {
          patch.plan = first.days;
          applied = plans.find((p) => p.fingerprint === first.fingerprint)?.name ?? first.name;
        }
        const st = res.state;
        if (st) {
          if (st.logs && typeof st.logs === "object") patch.logs = pruneLogs({ ...(st.logs as Record<string, DayLog>), ...s.logs });
          if (!s.onboarded && st.profile && typeof st.profile === "object") {
            patch.profile = migrateProfile(st.profile as Partial<Profile>);
            patch.onboarded = true;
          }
          if (Array.isArray(st.customFoods)) {
            const ids = new Set(s.customFoods.map((f) => f.id));
            patch.customFoods = [...s.customFoods, ...(st.customFoods as FoodCandidate[]).filter((f) => f && !ids.has(f.id))].slice(0, 300);
          }
          if (!s.planConfig && st.planConfig) patch.planConfig = st.planConfig as PlanConfig;
        }
        set(patch);
        return { plans: added.length, templates: templates.length - s.dayTemplates.length, applied };
      },
      renameNamedBackup: (id, name) =>
        set((s) => ({
          savedBackups: s.savedBackups.map((b) => (b.id === id ? { ...b, name } : b)),
        })),
    }),
    {
      name: STORE_KEY,
      // Schema-Version: bei Änderungen STATE_VERSION erhöhen + Schritt in migratePersisted ergänzen (nie Daten verwerfen)
      version: STATE_VERSION,
      migrate: (persisted, version) => migratePersisted(persisted, version) as unknown as AppState,
      // Laden erst nach prepareDurableStorage() (main.tsx), damit ein nativer Spiegel vorher zurückgespielt werden kann
      skipHydration: true,
      storage: typeof window === "undefined" ? undefined : createJSONStorage(() => localStorage),
      partialize: (s) => ({
        profile: s.profile,
        plan: s.plan,
        logs: s.logs,
        dayTemplates: s.dayTemplates,
        savedBackups: s.savedBackups,
        savedPlans: s.savedPlans,
        installDismissed: true,
        deepseekKey: s.deepseekKey,
        customFoods: s.customFoods,
        recentFoods: s.recentFoods,
        planConfig: s.planConfig,
        onboarded: s.onboarded,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        return {
          ...current,
          ...p,
          plan: normalizePlan(p.plan) ?? current.plan,
          profile: migrateProfile(p.profile),
          dayTemplates: normalizeTemplates(p.dayTemplates),
          savedPlans: normalizeSavedPlans(p.savedPlans),
          savedBackups: Array.isArray(p.savedBackups) ? p.savedBackups : [],
          installDismissed: true,
          deepseekKey: typeof p.deepseekKey === "string" ? p.deepseekKey : "",
          customFoods: Array.isArray(p.customFoods) ? p.customFoods : [],
          recentFoods: Array.isArray(p.recentFoods) ? p.recentFoods : [],
          planConfig: p.planConfig ?? null,
          // Bestandsnutzer (haben schon Daten) überspringen das Onboarding
          onboarded: typeof p.onboarded === "boolean" ? p.onboarded : Boolean(p.profile),
        };
      },
    },
  ),
);

export function useTodayLog() {
  const date = todayKey();
  const logs = useAppStore((s) => s.logs);
  return logs[date] ?? emptyLog(date);
}
