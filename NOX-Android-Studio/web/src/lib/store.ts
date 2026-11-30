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
  WorkoutDay,
} from "@/lib/types";
import { uid } from "@/lib/utils";

type AppState = {
  profile: Profile;
  plan: WorkoutDay[];
  logs: Record<string, DayLog>;
  dayTemplates: DayTemplate[];
  savedBackups: SavedBackup[];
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
      setPlan: (plan) => set({ plan }),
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
          deepseekKey: s.deepseekKey || undefined,
        };
      },
      importBackup: (data, opts) => {
        if (!data || data.version !== 1) return;
        set((s) => ({
          profile: migrateProfile(data.profile),
          plan: Array.isArray(data.plan) ? data.plan : s.plan,
          logs: data.logs && typeof data.logs === "object" ? data.logs : s.logs,
          dayTemplates: Array.isArray(data.dayTemplates) ? data.dayTemplates : s.dayTemplates,
          deepseekKey:
            opts?.includeKey && typeof data.deepseekKey === "string" ? data.deepseekKey : s.deepseekKey,
        }));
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
      renameNamedBackup: (id, name) =>
        set((s) => ({
          savedBackups: s.savedBackups.map((b) => (b.id === id ? { ...b, name } : b)),
        })),
    }),
    {
      name: "nox-app-v1",
      storage: typeof window === "undefined" ? undefined : createJSONStorage(() => localStorage),
      partialize: (s) => ({
        profile: s.profile,
        plan: s.plan,
        logs: s.logs,
        dayTemplates: s.dayTemplates,
        savedBackups: s.savedBackups,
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
          profile: migrateProfile(p.profile),
          dayTemplates: Array.isArray(p.dayTemplates) ? p.dayTemplates : [],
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
