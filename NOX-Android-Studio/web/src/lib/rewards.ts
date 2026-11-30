/** Verknüpft App-Aktionen mit dem Belohnungssystem (gamification.ts). */
import { BADGES, XP, useProgressStore } from "@/lib/gamification";
import { countCompletedSets, sumFoods } from "@/lib/macros";
import { hapticSuccess } from "@/lib/platform";
import { useAppStore } from "@/lib/store";
import { weekdayOf } from "@/lib/date";

export type Quest = { id: string; label: string; done: boolean; progress: number; target: number };

export function dailyQuests(date: string): Quest[] {
  const s = useAppStore.getState();
  const log = s.logs[date];
  const foods = log?.foods ?? [];
  const eaten = sumFoods(foods);
  const day = s.plan.find((d) => d.weekday === weekdayOf(date));
  const quests: Quest[] = [
    {
      id: "meals",
      label: "3 Lebensmittel eintragen",
      progress: Math.min(3, foods.length),
      target: 3,
      done: foods.length >= 3,
    },
    {
      id: "protein",
      label: `Proteinziel (${s.profile.proteinGoal} g)`,
      progress: Math.min(s.profile.proteinGoal, Math.round(eaten.protein)),
      target: s.profile.proteinGoal,
      done: eaten.protein >= s.profile.proteinGoal,
    },
  ];
  if (day && !day.rest && day.exercises.length) {
    const total = day.exercises.reduce((n, e) => n + e.sets, 0);
    const done = log ? day.exercises.reduce((n, e) => n + countCompletedSets(log, e.id, e.sets), 0) : 0;
    quests.push({
      id: "workout",
      label: `Training „${day.name}“ abschließen`,
      progress: log?.workoutDone ? total : done,
      target: total,
      done: Boolean(log?.workoutDone),
    });
  } else {
    quests.push({
      id: "weight",
      label: "Körpergewicht eintragen",
      progress: log?.bodyWeightKg ? 1 : 0,
      target: 1,
      done: Boolean(log?.bodyWeightKg),
    });
  }
  return quests;
}

function checkQuests(date: string) {
  const qs = dailyQuests(date);
  if (qs.every((q) => q.done)) {
    useProgressStore.getState().award(`quests:${date}`, XP.questBonus, "Alle Tagesziele geschafft!", {
      subtitle: "Perfekter Tag – weiter so.",
      big: true,
    });
    void hapticSuccess();
  }
}

export function rewardFoodLogged(date: string, entryId: string) {
  const award = useProgressStore.getState().award;
  award(`meal:${entryId}`, XP.meal, "Eingetragen", { silent: true, counter: "meals" });
  const s = useAppStore.getState();
  const eaten = sumFoods(s.logs[date]?.foods ?? []);
  if (eaten.protein >= s.profile.proteinGoal) {
    award(`protein:${date}`, XP.proteinGoal, "Proteinziel erreicht!", {
      subtitle: `${Math.round(eaten.protein)} g Protein heute`,
      big: true,
      counter: "proteinHits",
    });
    void hapticSuccess();
  }
  checkQuests(date);
}

export function rewardSet(date: string, key: string) {
  useProgressStore.getState().award(`set:${date}:${key}`, XP.set, "Satz erledigt", { silent: true });
}

export function rewardWorkout(date: string, dayName: string) {
  useProgressStore.getState().award(`workout:${date}`, XP.workout, "Training abgeschlossen!", {
    subtitle: `${dayName} ✔`,
    big: true,
    counter: "workouts",
  });
  void hapticSuccess();
  checkQuests(date);
}

export function rewardWeight(date: string) {
  useProgressStore.getState().award(`weight:${date}`, XP.weight, "Gewicht eingetragen", {
    silent: true,
    counter: "weights",
  });
  checkQuests(date);
}

export function rewardPlanConfigured() {
  const p = useProgressStore.getState();
  p.award("plan-configured", XP.planConfigured, "Plan erstellt!", { subtitle: BADGES.planner.desc, big: true });
  p.unlockBadge("planner");
}

export function rewardScan(date: string) {
  const p = useProgressStore.getState();
  p.award(`scan:${date}`, XP.scan, "Scan", { silent: true });
  p.unlockBadge("scanner");
}
