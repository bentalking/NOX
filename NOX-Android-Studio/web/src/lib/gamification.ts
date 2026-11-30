/**
 * Belohnungssystem (rechtlich unbedenklich):
 *  - XP, Level, Streaks, Abzeichen, Tagesziele – ausschließlich durch eigene Aktivität verdient.
 *  - KEIN Zufall, KEINE Lootboxen, NICHTS kaufbar, KEINE Geld- oder Sachpreise.
 *  - Belohnungen sind rein kosmetisch (Akzentfarben, Titel) bzw. motivierend.
 * Damit kein Glücksspiel i. S. v. § 3 GlüStV und konform mit
 * Apple Guideline 3.1.1/5.3 und Google Play "Real-Money Gambling, Games and Contests".
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { addDays, todayKey } from "@/lib/date";

export type BadgeId =
  | "first_meal"
  | "first_workout"
  | "streak_3"
  | "streak_7"
  | "streak_30"
  | "protein_hit_5"
  | "workouts_10"
  | "workouts_50"
  | "meals_100"
  | "weight_logger"
  | "planner"
  | "scanner"
  | "level_5"
  | "level_10";

export const BADGES: Record<BadgeId, { title: string; desc: string; emoji: string }> = {
  first_meal: { title: "Erster Bissen", desc: "Erste Mahlzeit eingetragen", emoji: "🍽️" },
  first_workout: { title: "Erste Einheit", desc: "Erstes Training abgeschlossen", emoji: "💪" },
  streak_3: { title: "Dranbleiber", desc: "3 Tage in Folge aktiv", emoji: "🔥" },
  streak_7: { title: "Wochen-Warrior", desc: "7 Tage in Folge aktiv", emoji: "⚡" },
  streak_30: { title: "Unaufhaltsam", desc: "30 Tage in Folge aktiv", emoji: "👑" },
  protein_hit_5: { title: "Protein-Profi", desc: "5× Proteinziel erreicht", emoji: "🥩" },
  workouts_10: { title: "Eisenfreund", desc: "10 Trainings abgeschlossen", emoji: "🏋️" },
  workouts_50: { title: "Maschine", desc: "50 Trainings abgeschlossen", emoji: "🤖" },
  meals_100: { title: "Buchhalter", desc: "100 Lebensmittel getrackt", emoji: "📒" },
  weight_logger: { title: "Waage-Held", desc: "Gewicht 7× eingetragen", emoji: "⚖️" },
  planner: { title: "Architekt", desc: "Eigenen Plan konfiguriert", emoji: "🧭" },
  scanner: { title: "Scanner", desc: "Barcode oder Foto genutzt", emoji: "📷" },
  level_5: { title: "Level 5", desc: "Level 5 erreicht", emoji: "🥈" },
  level_10: { title: "Level 10", desc: "Level 10 erreicht", emoji: "🥇" },
};

/** XP-Werte – fest, transparent, kein Zufall */
export const XP = {
  meal: 5,
  proteinGoal: 25,
  calorieGoal: 20,
  workout: 60,
  set: 2,
  weight: 10,
  questBonus: 40,
  planConfigured: 50,
  scan: 5,
} as const;

/** Benötigte Gesamt-XP für Level n (Level 1 = 0 XP) */
export function xpForLevel(level: number) {
  return 50 * (level - 1) * level;
}

export function levelFromXp(xp: number) {
  let l = 1;
  while (xpForLevel(l + 1) <= xp) l++;
  const cur = xpForLevel(l);
  const next = xpForLevel(l + 1);
  return { level: l, into: xp - cur, needed: next - cur, progress: (xp - cur) / (next - cur) };
}

export const LEVEL_TITLES = [
  "Rookie",
  "Starter",
  "Grinder",
  "Athlet",
  "Beast",
  "Elite",
  "Champion",
  "Legende",
  "Titan",
  "NOX",
];

export function levelTitle(level: number) {
  return LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.floor((level - 1) / 2))];
}

/** Kosmetische Freischaltungen durch Level */
export const ACCENT_UNLOCK_LEVEL: Record<string, number> = {
  white: 1,
  blue: 1,
  teal: 2,
  purple: 3,
  orange: 4,
  rose: 5,
  lime: 6,
  cyan: 8,
};

export type Reward = {
  id: string;
  title: string;
  subtitle?: string;
  xp: number;
  levelUp?: number;
  badges: BadgeId[];
  big?: boolean;
};

type Counters = {
  meals: number;
  workouts: number;
  proteinHits: number;
  weights: number;
};

type ProgressState = {
  xp: number;
  claimed: Record<string, true>;
  badges: Partial<Record<BadgeId, number>>;
  activeDays: string[];
  counters: Counters;
  queue: Reward[];
  /** Vergibt XP genau einmal pro `key` (idempotent). */
  award: (key: string, xp: number, title: string, opts?: { subtitle?: string; big?: boolean; silent?: boolean; counter?: keyof Counters }) => void;
  unlockBadge: (id: BadgeId) => void;
  markActive: (date?: string) => void;
  dismissReward: () => void;
};

export function computeStreak(activeDays: string[], today = todayKey()): number {
  const set = new Set(activeDays);
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

function badgeChecks(s: Pick<ProgressState, "xp" | "activeDays" | "counters">): BadgeId[] {
  const out: BadgeId[] = [];
  const streak = computeStreak(s.activeDays);
  const { level } = levelFromXp(s.xp);
  if (s.counters.meals >= 1) out.push("first_meal");
  if (s.counters.workouts >= 1) out.push("first_workout");
  if (s.counters.workouts >= 10) out.push("workouts_10");
  if (s.counters.workouts >= 50) out.push("workouts_50");
  if (s.counters.meals >= 100) out.push("meals_100");
  if (s.counters.proteinHits >= 5) out.push("protein_hit_5");
  if (s.counters.weights >= 7) out.push("weight_logger");
  if (streak >= 3) out.push("streak_3");
  if (streak >= 7) out.push("streak_7");
  if (streak >= 30) out.push("streak_30");
  if (level >= 5) out.push("level_5");
  if (level >= 10) out.push("level_10");
  return out;
}

export const useProgressStore = create<ProgressState>()(
  persist(
    (set, get) => ({
      xp: 0,
      claimed: {},
      badges: {},
      activeDays: [],
      counters: { meals: 0, workouts: 0, proteinHits: 0, weights: 0 },
      queue: [],
      award: (key, xp, title, opts) => {
        const s = get();
        if (s.claimed[key]) return;
        const before = levelFromXp(s.xp).level;
        const counters = opts?.counter ? { ...s.counters, [opts.counter]: s.counters[opts.counter] + 1 } : s.counters;
        const nextXp = s.xp + xp;
        const today = todayKey();
        const activeDays = s.activeDays.includes(today) ? s.activeDays : [...s.activeDays, today].slice(-400);
        const after = levelFromXp(nextXp).level;
        const newBadges = badgeChecks({ xp: nextXp, activeDays, counters }).filter((b) => !s.badges[b]);
        const badges = { ...s.badges };
        for (const b of newBadges) badges[b] = Date.now();
        const reward: Reward = {
          id: key,
          title,
          subtitle: opts?.subtitle,
          xp,
          levelUp: after > before ? after : undefined,
          badges: newBadges,
          big: opts?.big || after > before || newBadges.length > 0,
        };
        const show = !opts?.silent || reward.big;
        set({
          xp: nextXp,
          claimed: { ...s.claimed, [key]: true },
          counters,
          activeDays,
          badges,
          queue: show ? [...s.queue, reward] : s.queue,
        });
      },
      unlockBadge: (id) => {
        const s = get();
        if (s.badges[id]) return;
        set({
          badges: { ...s.badges, [id]: Date.now() },
          queue: [...s.queue, { id: `badge:${id}`, title: "Abzeichen freigeschaltet", xp: 0, badges: [id], big: true }],
        });
      },
      markActive: (date = todayKey()) => {
        const s = get();
        if (s.activeDays.includes(date)) return;
        set({ activeDays: [...s.activeDays, date].slice(-400) });
      },
      dismissReward: () => set((s) => ({ queue: s.queue.slice(1) })),
    }),
    {
      name: "nox-progress-v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        xp: s.xp,
        claimed: s.claimed,
        badges: s.badges,
        activeDays: s.activeDays,
        counters: s.counters,
      }),
    },
  ),
);
