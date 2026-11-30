/** Plan-Konfigurator: erzeugt aus wenigen Angaben einen kompletten Wochenplan. */
import type { Exercise, PlanConfig, PlanEquipment, PlanGoal, PlanLevel, PlanSplit, WorkoutDay } from "@/lib/types";
import { uid } from "@/lib/utils";

type Session = "full_a" | "full_b" | "full_c" | "upper" | "lower" | "push" | "pull" | "legs" | "chest" | "back" | "shoulders" | "arms";

const SESSION_NAME: Record<Session, string> = {
  full_a: "Ganzkörper A",
  full_b: "Ganzkörper B",
  full_c: "Ganzkörper C",
  upper: "Oberkörper",
  lower: "Unterkörper",
  push: "Push",
  pull: "Pull",
  legs: "Beine",
  chest: "Brust",
  back: "Rücken",
  shoulders: "Schultern",
  arms: "Arme",
};

type Lib = Record<Session, string[]>;

const GYM: Lib = {
  full_a: ["Kniebeugen", "Bankdrücken", "Langhantelrudern", "Schulterdrücken", "Rumänisches Kreuzheben", "Bizepscurls", "Plank"],
  full_b: ["Kreuzheben", "Schrägbankdrücken Kurzhantel", "Latzug", "Beinpresse", "Seitheben", "Trizepsdrücken Kabel", "Hanging Leg Raises"],
  full_c: ["Frontkniebeugen", "Dips", "Klimmzüge", "Ausfallschritte", "Face Pulls", "Hammercurls", "Cable Crunch"],
  upper: ["Bankdrücken", "Langhantelrudern", "Schulterdrücken", "Latzug", "Seitheben", "Bizepscurls", "Trizepsdrücken Kabel"],
  lower: ["Kniebeugen", "Rumänisches Kreuzheben", "Beinpresse", "Beinbeuger", "Wadenheben", "Hip Thrust", "Plank"],
  push: ["Bankdrücken", "Schrägbankdrücken Kurzhantel", "Schulterdrücken", "Seitheben", "Cable Flys", "Trizepsdrücken Kabel", "Dips"],
  pull: ["Kreuzheben", "Klimmzüge", "Langhantelrudern", "Latzug eng", "Face Pulls", "Bizepscurls", "Hammercurls"],
  legs: ["Kniebeugen", "Rumänisches Kreuzheben", "Beinpresse", "Beinstrecker", "Beinbeuger", "Wadenheben", "Hanging Leg Raises"],
  chest: ["Bankdrücken", "Schrägbankdrücken Kurzhantel", "Cable Flys", "Dips", "Butterfly", "Liegestütze", "Pullover"],
  back: ["Kreuzheben", "Klimmzüge", "Langhantelrudern", "Latzug", "Kabelrudern", "Face Pulls", "Hyperextensions"],
  shoulders: ["Schulterdrücken", "Seitheben", "Reverse Flys", "Arnold Press", "Frontheben", "Shrugs", "Face Pulls"],
  arms: ["SZ-Curls", "Enges Bankdrücken", "Hammercurls", "French Press", "Konzentrationscurls", "Trizepsdrücken Kabel", "Unterarmcurls"],
};

const DUMBBELLS: Lib = {
  full_a: ["Goblet Squats", "Kurzhantel Bankdrücken", "Einarmiges Rudern", "Kurzhantel Schulterdrücken", "Rumänisches Kreuzheben KH", "Bizepscurls KH", "Plank"],
  full_b: ["Ausfallschritte KH", "Schrägbankdrücken KH", "Reverse Flys", "Seitheben", "Hip Thrust KH", "Trizeps Overhead KH", "Russian Twists"],
  full_c: ["Bulgarian Split Squats", "Liegestütze", "Kurzhantel Rudern beidarmig", "Arnold Press", "Step-ups KH", "Hammercurls", "Dead Bug"],
  upper: ["Kurzhantel Bankdrücken", "Einarmiges Rudern", "Kurzhantel Schulterdrücken", "Reverse Flys", "Seitheben", "Bizepscurls KH", "Trizeps Overhead KH"],
  lower: ["Goblet Squats", "Rumänisches Kreuzheben KH", "Bulgarian Split Squats", "Hip Thrust KH", "Wadenheben KH", "Step-ups KH", "Plank"],
  push: ["Kurzhantel Bankdrücken", "Schrägbankdrücken KH", "Kurzhantel Schulterdrücken", "Seitheben", "Kurzhantel Flys", "Trizeps Overhead KH", "Liegestütze"],
  pull: ["Einarmiges Rudern", "Kurzhantel Rudern beidarmig", "Reverse Flys", "Pullover KH", "Shrugs KH", "Bizepscurls KH", "Hammercurls"],
  legs: ["Goblet Squats", "Rumänisches Kreuzheben KH", "Ausfallschritte KH", "Bulgarian Split Squats", "Hip Thrust KH", "Wadenheben KH", "Russian Twists"],
  chest: ["Kurzhantel Bankdrücken", "Schrägbankdrücken KH", "Kurzhantel Flys", "Liegestütze", "Pullover KH", "Enge Liegestütze", "Squeeze Press"],
  back: ["Einarmiges Rudern", "Kurzhantel Rudern beidarmig", "Pullover KH", "Reverse Flys", "Shrugs KH", "Renegade Rows", "Superman"],
  shoulders: ["Kurzhantel Schulterdrücken", "Seitheben", "Reverse Flys", "Arnold Press", "Frontheben", "Shrugs KH", "Upright Rows KH"],
  arms: ["Bizepscurls KH", "Trizeps Overhead KH", "Hammercurls", "Kickbacks", "Konzentrationscurls", "Enge Liegestütze", "Zottman Curls"],
};

const BODYWEIGHT: Lib = {
  full_a: ["Kniebeugen", "Liegestütze", "Australian Pull-ups", "Pike Push-ups", "Glute Bridge", "Plank", "Mountain Climbers"],
  full_b: ["Ausfallschritte", "Dips am Stuhl", "Klimmzüge / Negativ", "Burpees", "Einbeinige Glute Bridge", "Side Plank", "Hollow Hold"],
  full_c: ["Bulgarian Split Squats", "Enge Liegestütze", "Superman", "Wall Sit", "Jump Squats", "Bear Crawl", "Leg Raises"],
  upper: ["Liegestütze", "Australian Pull-ups", "Pike Push-ups", "Dips am Stuhl", "Klimmzüge / Negativ", "Enge Liegestütze", "Plank"],
  lower: ["Kniebeugen", "Ausfallschritte", "Bulgarian Split Squats", "Glute Bridge", "Wadenheben", "Wall Sit", "Leg Raises"],
  push: ["Liegestütze", "Pike Push-ups", "Dips am Stuhl", "Enge Liegestütze", "Decline Push-ups", "Plank", "Shoulder Taps"],
  pull: ["Klimmzüge / Negativ", "Australian Pull-ups", "Superman", "Towel Rows", "Reverse Snow Angels", "Hollow Hold", "Dead Hang"],
  legs: ["Kniebeugen", "Ausfallschritte", "Bulgarian Split Squats", "Glute Bridge", "Jump Squats", "Wadenheben", "Wall Sit"],
  chest: ["Liegestütze", "Decline Push-ups", "Breite Liegestütze", "Dips am Stuhl", "Enge Liegestütze", "Plank", "Archer Push-ups"],
  back: ["Klimmzüge / Negativ", "Australian Pull-ups", "Superman", "Towel Rows", "Reverse Snow Angels", "Dead Hang", "Bird Dog"],
  shoulders: ["Pike Push-ups", "Shoulder Taps", "Handstand-Hold an Wand", "Y-T-W Raises", "Plank to Down Dog", "Arm Circles", "Bear Crawl"],
  arms: ["Enge Liegestütze", "Dips am Stuhl", "Chin-ups / Negativ", "Towel Curls", "Diamond Push-ups", "Plank", "Dead Hang"],
};

const LIBS: Record<PlanEquipment, Lib> = { gym: GYM, dumbbells: DUMBBELLS, bodyweight: BODYWEIGHT };

const SPLIT_ROTATION: Record<PlanSplit, Session[]> = {
  fullbody: ["full_a", "full_b", "full_c"],
  upperlower: ["upper", "lower"],
  ppl: ["push", "pull", "legs"],
  bro: ["chest", "back", "legs", "shoulders", "arms"],
};

export const DEFAULT_DAYS: Record<number, number[]> = {
  1: [1],
  2: [1, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
  7: [0, 1, 2, 3, 4, 5, 6],
};

export function recommendSplit(daysPerWeek: number): PlanSplit {
  if (daysPerWeek <= 3) return "fullbody";
  if (daysPerWeek === 4) return "upperlower";
  if (daysPerWeek >= 6) return "ppl";
  return "ppl";
}

function scheme(goal: PlanGoal, level: PlanLevel, isMain: boolean): { sets: number; reps: string } {
  const extra = level === "advanced" ? 1 : 0;
  const base = level === "beginner" ? 3 : 3 + extra;
  switch (goal) {
    case "strength":
      return isMain ? { sets: base + 1, reps: "4–6" } : { sets: base, reps: "8–10" };
    case "fatloss":
      return { sets: base, reps: isMain ? "10–12" : "12–15" };
    case "fitness":
      return { sets: Math.max(2, base - 1), reps: isMain ? "10–12" : "12–15" };
    default:
      return isMain ? { sets: base + (level === "beginner" ? 0 : 1), reps: "6–10" } : { sets: base, reps: "10–12" };
  }
}

function exerciseCount(minutes: number) {
  if (minutes <= 30) return 4;
  if (minutes <= 45) return 5;
  if (minutes <= 60) return 6;
  return 7;
}

export function generatePlan(cfg: PlanConfig, previous?: WorkoutDay[]): WorkoutDay[] {
  const lib = LIBS[cfg.equipment];
  const rotation = SPLIT_ROTATION[cfg.split];
  const days = [...cfg.trainingDays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const count = exerciseCount(cfg.sessionMinutes);
  const byWeekday = new Map<number, Session>();
  days.forEach((wd, i) => byWeekday.set(wd, rotation[i % rotation.length]));

  return [1, 2, 3, 4, 5, 6, 0].map<WorkoutDay>((weekday) => {
    const prevId = previous?.find((d) => d.weekday === weekday)?.id;
    const session = byWeekday.get(weekday);
    if (!session) {
      return { id: prevId ?? uid("day"), weekday, name: "Ruhetag", rest: true, exercises: [] };
    }
    const exercises: Exercise[] = lib[session].slice(0, count).map((name, i) => {
      const s = scheme(cfg.goal, cfg.level, i < 2);
      return { id: uid("ex"), name, sets: s.sets, reps: s.reps, weightKg: 0, notes: i < 2 ? "Hauptübung" : "" };
    });
    return { id: prevId ?? uid("day"), weekday, name: SESSION_NAME[session], rest: false, exercises };
  });
}

export const GOAL_LABEL: Record<PlanGoal, string> = {
  muscle: "Muskelaufbau",
  strength: "Kraft",
  fatloss: "Fettabbau",
  fitness: "Fitness",
};
export const SPLIT_LABEL: Record<PlanSplit, string> = {
  fullbody: "Ganzkörper",
  upperlower: "Ober-/Unterkörper",
  ppl: "Push / Pull / Beine",
  bro: "Muskelgruppen-Split",
};
export const LEVEL_LABEL: Record<PlanLevel, string> = {
  beginner: "Einsteiger",
  intermediate: "Fortgeschritten",
  advanced: "Profi",
};
export const EQUIPMENT_LABEL: Record<PlanEquipment, string> = {
  gym: "Fitnessstudio",
  dumbbells: "Kurzhanteln",
  bodyweight: "Eigengewicht",
};
