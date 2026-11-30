export type TabId = "home" | "plan" | "food" | "stats";

export type Sex = "male" | "female";

export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very";

export type Goal = "cut" | "maintain" | "bulk";

export type ThemeMode = "dark" | "light";

export type AccentColor =
  | "blue"
  | "white"
  | "purple"
  | "teal"
  | "orange"
  | "rose"
  | "lime"
  | "cyan";

export type Profile = {
  name: string;
  sex: Sex;
  age: number;
  weightKg: number;
  heightCm: number;
  activity: ActivityLevel;
  goal: Goal;
  calorieGoal: number;
  proteinGoal: number;
  carbGoal: number;
  fatGoal: number;
  accent: AccentColor;
  theme: ThemeMode;
};

export type Exercise = {
  id: string;
  name: string;
  sets: number;
  reps: string;
  weightKg: number;
  notes: string;
};

export type WorkoutDay = {
  id: string;
  weekday: number;
  name: string;
  rest: boolean;
  exercises: Exercise[];
};

/** Gespeicherter Trainingsplan / Split (ganze Woche) mit Namen – erscheint in „Meine Splits“ */
export type SavedPlan = {
  id: string;
  name: string;
  days: WorkoutDay[];
  createdAt: number;
  updatedAt: number;
  /** woher der Eintrag stammt: selbst gespeichert, automatisch übernommen (Update/Migration), Backup, Import */
  source: "user" | "auto" | "migrated" | "backup" | "import";
  /** Inhalts-Fingerabdruck zum Entdoppeln (gleicher Plan → kein zweiter Eintrag) */
  fingerprint: string;
};

export type DayTemplate = {
  id: string;
  name: string;
  exercises: Exercise[];
  createdAt: number;
};

export type FoodEntry = {
  id: string;
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  source: "local" | "manual" | "ai" | "photo" | "off" | "usda" | "barcode" | "custom";
  meal?: MealType;
  brand?: string;
  createdAt: number;
};

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export type PlanGoal = "muscle" | "strength" | "fatloss" | "fitness";
export type PlanSplit = "fullbody" | "upperlower" | "ppl" | "bro";
export type PlanLevel = "beginner" | "intermediate" | "advanced";
export type PlanEquipment = "gym" | "dumbbells" | "bodyweight";

/** Konfiguration des Trainingsplans (Plan-Konfigurator) */
export type PlanConfig = {
  goal: PlanGoal;
  daysPerWeek: number;
  trainingDays: number[];
  split: PlanSplit;
  level: PlanLevel;
  equipment: PlanEquipment;
  sessionMinutes: number;
  updatedAt: number;
};

export type DayLog = {
  date: string;
  foods: FoodEntry[];
  completedSets: Record<string, boolean>;
  bodyWeightKg?: number;
  workoutDone?: boolean;
};

export type FoodItem = {
  name: string;
  aliases: string[];
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  pieceGrams?: number;
};

export type NoxBackup = {
  version: 1;
  exportedAt: string;
  profile: Profile;
  plan: WorkoutDay[];
  logs: Record<string, DayLog>;
  dayTemplates: DayTemplate[];
  /** seit 1.2.3: „Meine Splits“ */
  savedPlans?: SavedPlan[];
  deepseekKey?: string;
};

/** Named snapshot stored in-app for one-tap restore */
export type SavedBackup = {
  id: string;
  name: string;
  createdAt: number;
  data: NoxBackup;
};
