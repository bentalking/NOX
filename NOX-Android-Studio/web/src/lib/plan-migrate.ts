/**
 * Versionierte Speicherung + Migrationskette für alle bisherigen NOX-Datenstände.
 *
 * Historie (aus dem Repo geprüft): Alle NOX-Web-Versionen – auch die alte WebView-App „com.nox.app“
 * (file:///android_asset/web/index.html) – speichern per zustand/persist unter dem localStorage-Key
 * „nox-app-v1“ als {"state":{…},"version":0}. Schema von Exercise/WorkoutDay ist seit der ersten Version gleich;
 * dayTemplates (seit 03.10.2026), savedBackups (seit 03.10.2026), planConfig/customFoods/… (seit 1.1) kamen dazu.
 *
 *   v0 → v1  Felder normalisieren (fehlende Arrays, Zahlen/Strings, IDs), nichts verwerfen
 *   v1 → v2  „Meine Splits“ (savedPlans): eigener Plan + Pläne aus benannten Backups werden automatisch mit
 *            Namen übernommen, entdoppelt per Fingerabdruck
 *
 * Grundsatz: Migrationen löschen nie Daten. Unbekannte Felder bleiben erhalten; was nicht lesbar ist, wird
 * übersprungen statt den ganzen Stand zu verwerfen. Ohne Abhängigkeiten (läuft auch in Node-Tests).
 */
import type { DayTemplate, Exercise, SavedBackup, SavedPlan, WorkoutDay } from "./types.ts";
import { DEFAULT_PLAN } from "./defaults.ts";

export const STORE_KEY = "nox-app-v1";
export const STATE_VERSION = 2;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

let seq = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function num(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const n = Number(String(v ?? "").replace(",", ".").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : fallback;
}

export function normalizeExercise(raw: unknown, i: number, dayId: string): Exercise | null {
  if (!isObj(raw)) return null;
  const name = String(raw.name ?? raw.title ?? "").trim();
  if (!name) return null;
  return {
    ...raw, // unbekannte Felder behalten
    id: typeof raw.id === "string" && raw.id ? raw.id : `${dayId}-ex${i}`,
    name,
    sets: Math.max(1, Math.round(num(raw.sets, 3))),
    reps: String(raw.reps ?? "10"),
    weightKg: Math.max(0, num(raw.weightKg ?? raw.weight ?? raw.kg, 0)),
    notes: String(raw.notes ?? raw.note ?? ""),
  } as Exercise;
}

export function normalizeDay(raw: unknown, i: number): WorkoutDay | null {
  if (!isObj(raw)) return null;
  const weekdayRaw = raw.weekday ?? raw.day ?? raw.dayOfWeek;
  const weekday = Number.isInteger(Number(weekdayRaw)) && Number(weekdayRaw) >= 0 && Number(weekdayRaw) <= 6 ? Number(weekdayRaw) : (i + 1) % 7;
  const id = typeof raw.id === "string" && raw.id ? raw.id : `day-${weekday}`;
  const exercises = (Array.isArray(raw.exercises) ? raw.exercises : [])
    .map((e, j) => normalizeExercise(e, j, id))
    .filter((e): e is Exercise => !!e);
  return {
    ...raw,
    id,
    weekday,
    name: String(raw.name ?? raw.title ?? "").trim() || (exercises.length ? "Training" : "Ruhetag"),
    rest: typeof raw.rest === "boolean" ? raw.rest : exercises.length === 0,
    exercises,
  } as WorkoutDay;
}

/** null = nicht lesbar (dann bleibt der bisherige Plan) */
export function normalizePlan(raw: unknown): WorkoutDay[] | null {
  if (!Array.isArray(raw)) return null;
  const days = raw.map((d, i) => normalizeDay(d, i)).filter((d): d is WorkoutDay => !!d);
  return days.length ? days : null;
}

/** Inhalts-Fingerabdruck (unabhängig von IDs) – FNV-1a 32 bit */
export function planFingerprint(days: WorkoutDay[]): string {
  const canon = [...days]
    .sort((a, b) => a.weekday - b.weekday)
    .map((d) => [d.weekday, d.name.trim().toLowerCase(), d.rest ? 1 : 0, d.exercises.map((e) => [e.name.trim().toLowerCase(), e.sets, e.reps, e.weightKg])]);
  const str = JSON.stringify(canon);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export const DEFAULT_FINGERPRINT = planFingerprint(DEFAULT_PLAN);
export const isDefaultPlan = (days: WorkoutDay[]) => planFingerprint(days) === DEFAULT_FINGERPRINT;

/** Name aus den Trainingstagen, z. B. „Push / Pull / Beine“ */
export function suggestPlanName(days: WorkoutDay[]): string {
  const names: string[] = [];
  for (const d of [...days].sort((a, b) => a.weekday - b.weekday)) {
    if (d.rest || !d.exercises.length) continue;
    const n = d.name.trim();
    if (n && !names.includes(n)) names.push(n);
  }
  const s = names.join(" / ");
  return s ? (s.length > 48 ? `${s.slice(0, 47)}…` : s) : "Mein Split";
}

export function makeSavedPlan(days: WorkoutDay[], name: string, source: SavedPlan["source"], at = Date.now()): SavedPlan {
  const clean = normalizePlan(days) ?? [];
  return { id: newId("split"), name: name.trim() || suggestPlanName(clean), days: clean, createdAt: at, updatedAt: at, source, fingerprint: planFingerprint(clean) };
}

export function normalizeSavedPlans(raw: unknown): SavedPlan[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedPlan[] = [];
  for (const r of raw) {
    if (!isObj(r)) continue;
    const days = normalizePlan(r.days ?? r.plan);
    if (!days) continue;
    const createdAt = num(r.createdAt, Date.now());
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : newId("split"),
      name: String(r.name ?? "").trim() || suggestPlanName(days),
      days,
      createdAt,
      updatedAt: num(r.updatedAt, createdAt),
      source: (["user", "auto", "migrated", "backup", "import"] as const).includes(r.source as SavedPlan["source"]) ? (r.source as SavedPlan["source"]) : "user",
      fingerprint: planFingerprint(days),
    });
  }
  return out;
}

/** Fügt Pläne hinzu; gleicher Inhalt (Fingerabdruck) wird nicht doppelt angelegt – der vorhandene Name bleibt. */
export function mergeSavedPlans(existing: SavedPlan[], incoming: SavedPlan[]): { plans: SavedPlan[]; added: SavedPlan[] } {
  const plans = [...existing];
  const added: SavedPlan[] = [];
  for (const p of incoming) {
    if (!p.days.length || isDefaultPlan(p.days)) continue;
    if (plans.some((x) => x.fingerprint === p.fingerprint)) continue;
    plans.push(p);
    added.push(p);
  }
  return { plans, added };
}

export function normalizeTemplates(raw: unknown): DayTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: DayTemplate[] = [];
  raw.forEach((t, i) => {
    if (!isObj(t)) return;
    const id = typeof t.id === "string" && t.id ? t.id : `tpl-${i}`;
    const exercises = (Array.isArray(t.exercises) ? t.exercises : []).map((e, j) => normalizeExercise(e, j, id)).filter((e): e is Exercise => !!e);
    if (!exercises.length) return;
    out.push({ ...t, id, name: String(t.name ?? "").trim() || "Vorlage", exercises, createdAt: num(t.createdAt, 0) } as DayTemplate);
  });
  return out;
}

/** Vorlagen zusammenführen (gleicher Name + gleiche Übungen → nicht doppelt) */
export function mergeTemplates(existing: DayTemplate[], incoming: DayTemplate[]): DayTemplate[] {
  const key = (t: DayTemplate) => `${t.name.trim().toLowerCase()}|${t.exercises.map((e) => `${e.name.toLowerCase()}:${e.sets}:${e.reps}`).join(",")}`;
  const seen = new Set(existing.map(key));
  const out = [...existing];
  for (const t of incoming) {
    if (seen.has(key(t))) continue;
    seen.add(key(t));
    out.push(t);
  }
  return out;
}

function normalizeBackups(raw: unknown): SavedBackup[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((b): b is SavedBackup => isObj(b) && isObj((b as Obj).data)).map((b) => ({ ...b, name: String(b.name ?? "Backup") }));
}

/**
 * Migrationskette: beliebiger alter Stand → aktuelles Schema (STATE_VERSION).
 * `raw` ist der `state`-Teil aus localStorage (zustand). Gibt immer ein Objekt zurück, wirft nie.
 */
export function migratePersisted(raw: unknown, fromVersion: number, now = Date.now()): Obj {
  const s: Obj = isObj(raw) ? { ...raw } : {};
  const v = Number.isFinite(fromVersion) ? fromVersion : 0;

  // ---- v0 → v1: normalisieren ----
  const plan = normalizePlan(s.plan);
  if (plan) s.plan = plan;
  else if (s.plan !== undefined) {
    s.legacyPlanRaw = s.plan; // unlesbar → aufheben statt wegwerfen
    delete s.plan;
  }
  s.dayTemplates = normalizeTemplates(s.dayTemplates);
  s.savedBackups = normalizeBackups(s.savedBackups);
  s.savedPlans = normalizeSavedPlans(s.savedPlans);

  // ---- v1 → v2: „Meine Splits“ automatisch füllen ----
  if (v < 2) {
    const seeds: SavedPlan[] = [];
    // Zuerst die vom Nutzer benannten Backups → bei gleichem Plan gewinnt SEIN Name („wie davor“)
    for (const b of s.savedBackups as SavedBackup[]) {
      const bp = normalizePlan((b.data as unknown as Obj)?.plan);
      if (bp && !isDefaultPlan(bp)) seeds.push(makeSavedPlan(bp, b.name, "backup", num(b.createdAt, now)));
    }
    if (plan && !isDefaultPlan(plan)) seeds.push(makeSavedPlan(plan, suggestPlanName(plan), "migrated", now));
    s.savedPlans = mergeSavedPlans(s.savedPlans as SavedPlan[], seeds).plans;
  }
  return s;
}

export type ImportResult = {
  plans: SavedPlan[];
  templates: DayTemplate[];
  /** vollständiger Datenstand (Profil, Logs …), falls enthalten */
  state: Obj | null;
  kind: "backup" | "persisted" | "state" | "plans" | "plan";
};

/**
 * Liest alles, was NOX je exportiert hat: Backup-JSON (version 1), rohen localStorage-Wert
 * ({"state":…,"version":…}), reinen State, Liste von Splits oder nur einen Wochenplan.
 */
export function parseImport(text: string, now = Date.now()): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(String(text ?? "").trim());
  } catch {
    throw new Error("Kein gültiger NOX-Export (JSON).");
  }
  if (Array.isArray(data)) {
    if (data.some((x) => isObj(x) && (x.days || (x.plan && x.name)))) {
      const plans = normalizeSavedPlans(data).map((p) => ({ ...p, source: "import" as const }));
      if (plans.length) return { plans, templates: [], state: null, kind: "plans" };
    }
    const plan = normalizePlan(data);
    if (plan) return { plans: [makeSavedPlan(plan, suggestPlanName(plan), "import", now)], templates: [], state: null, kind: "plan" };
    throw new Error("Keine Trainingspläne gefunden.");
  }
  if (!isObj(data)) throw new Error("Kein gültiger NOX-Export.");
  let kind: ImportResult["kind"] = "state";
  let stateRaw: Obj = data;
  let version = 0;
  if (isObj(data.state)) {
    stateRaw = data.state;
    version = num(data.version, 0);
    kind = "persisted";
  } else if (data.version === 1 && data.exportedAt) {
    kind = "backup";
  } else if (typeof data[STORE_KEY] === "string") {
    // komplettes localStorage als Objekt exportiert
    return parseImport(String(data[STORE_KEY]), now);
  }
  const state = migratePersisted(stateRaw, version, now);
  const plans: SavedPlan[] = [...(state.savedPlans as SavedPlan[])].map((p) => ({ ...p }));
  if (Array.isArray(state.plan) && !isDefaultPlan(state.plan as WorkoutDay[]) && !plans.some((p) => p.fingerprint === planFingerprint(state.plan as WorkoutDay[]))) {
    plans.unshift(makeSavedPlan(state.plan as WorkoutDay[], suggestPlanName(state.plan as WorkoutDay[]), "import", now));
  }
  if (!plans.length && !(state.dayTemplates as DayTemplate[]).length && !isObj(state.profile)) throw new Error("Keine NOX-Daten gefunden.");
  return { plans, templates: state.dayTemplates as DayTemplate[], state, kind };
}
