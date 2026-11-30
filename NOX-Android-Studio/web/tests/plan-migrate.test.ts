// Migrationstests mit Alberts echtem Split (node --test, Type-Stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_FINGERPRINT,
  STATE_VERSION,
  mergeSavedPlans,
  migratePersisted,
  normalizeExercise,
  parseImport,
  planFingerprint,
} from "../src/lib/plan-migrate.ts";
import { DEFAULT_PLAN } from "../src/lib/defaults.ts";
import type { SavedPlan, WorkoutDay } from "../src/lib/types.ts";

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

// Erwartung laut Albert (Mo/Fr: Brust Rücken, Di/Sa: Schultern Arme, Mi/Do/So Ruhetag)
const MO = [["Butterfly", 2, 42], ["Schrägbank", 2, 40], ["Seitliche Schulter", 2, 9], ["Latzug", 2, 34.5], ["Rudern", 2, 39]];
const DI = [["Vordere Schulter", 2, 30], ["Seitliche Schulter", 2, 9], ["Bizeps", 3, 40], ["Trizeps", 3, 10]];
const WEEK: Record<number, { name: string; ex: (string | number)[][] } | null> = {
  1: { name: "Brust Rücken", ex: MO },
  2: { name: "Schultern Arme", ex: DI },
  3: null,
  4: null,
  5: { name: "Brust Rücken", ex: MO },
  6: { name: "Schultern Arme", ex: DI },
  0: null,
};

function assertAlbertWeek(days: WorkoutDay[]) {
  assert.equal(days.length, 7, "7 Tage");
  for (const [wd, exp] of Object.entries(WEEK)) {
    const d = days.find((x) => x.weekday === Number(wd));
    assert.ok(d, `Wochentag ${wd} fehlt`);
    if (!exp) {
      assert.equal(d.rest, true, `Wochentag ${wd} sollte Ruhetag sein`);
      assert.equal(d.exercises.length, 0);
      continue;
    }
    assert.equal(d.rest, false);
    assert.equal(d.name, exp.name);
    assert.deepEqual(
      d.exercises.map((e) => [e.name, e.sets, e.weightKg]),
      exp.ex,
      `Übungen ${exp.name} (Wochentag ${wd})`,
    );
  }
}

const load = (n: string) => {
  const raw = JSON.parse(fx(n));
  return migratePersisted(raw.state, raw.version, 1764500000000);
};

test("alter App-Stand (v0, com.nox.app) → aktueller Plan unverändert, 7-Tage-Woche identisch", () => {
  const s = load("albert-split-v0-oldapp.json");
  assertAlbertWeek(s.plan as WorkoutDay[]);
  // IDs bleiben erhalten (erledigte Sätze im Log passen weiter)
  assert.equal((s.plan as WorkoutDay[])[0].exercises[0].id, "exmo1");
  assert.ok((s.logs as Record<string, unknown>)["2026-11-27"], "Logs bleiben");
  assert.equal((s.dayTemplates as unknown[]).length, 1, "Vorlage bleibt");
  assert.equal((s.savedBackups as unknown[]).length, 1, "benanntes Backup bleibt");
});

test("nach Update steht der Split in „Meine Splits“ mit Namen – genau einmal (Plan == Backup-Plan → entdoppelt)", () => {
  const s = load("albert-split-v0-oldapp.json");
  const plans = s.savedPlans as SavedPlan[];
  assert.equal(plans.length, 1, "kein Duplikat");
  assert.equal(plans[0].name, "Mein Gym Split", "Name, den der Nutzer vorher vergeben hat");
  assertAlbertWeek(plans[0].days);
});

test("erste Version (Gewicht „34,5“ als Text, Sätze als Text, ohne Vorlagen/Backups) → Werte korrekt", () => {
  const s = load("albert-split-v0-first.json");
  assertAlbertWeek(s.plan as WorkoutDay[]);
  assert.deepEqual(s.dayTemplates, []);
  assert.equal((s.savedPlans as SavedPlan[]).length, 1);
  assert.equal(normalizeExercise({ name: "Latzug", sets: "2", weightKg: "34,5 kg" }, 0, "d")?.weightKg, 34.5);
});

test("wiederholtes Starten/Migrieren erzeugt keine Duplikate", () => {
  let s = load("albert-split-v0-oldapp.json");
  for (let i = 0; i < 5; i++) s = migratePersisted(JSON.parse(JSON.stringify(s)), i % 2 ? 0 : STATE_VERSION);
  assert.equal((s.savedPlans as SavedPlan[]).length, 1);
  assertAlbertWeek((s.savedPlans as SavedPlan[])[0].days);
});

test("Import der Backup-Datei / des Roh-localStorage → gleicher Split, Merge ohne Duplikat", () => {
  const fromFile = parseImport(fx("albert-split-backup-v1.json"));
  assert.equal(fromFile.kind, "backup");
  assertAlbertWeek(fromFile.plans[0].days);
  const fromRaw = parseImport(fx("albert-split-v0-oldapp.json"));
  assert.equal(fromRaw.kind, "persisted");
  const existing = load("albert-split-v0-oldapp.json").savedPlans as SavedPlan[];
  const merged = mergeSavedPlans(existing, [...fromFile.plans, ...fromRaw.plans]);
  assert.equal(merged.plans.length, 1, "Import desselben Splits legt nichts doppelt an");
  assert.equal(merged.added.length, 0);
  // ganzes localStorage als Objekt
  assertAlbertWeek(parseImport(JSON.stringify({ "nox-app-v1": fx("albert-split-v0-oldapp.json") })).plans[0].days);
});

test("Plan-Export (Datei) → Import auf frischem Gerät ergibt identischen Split mit Namen", () => {
  const s = load("albert-split-v0-oldapp.json");
  const file = JSON.stringify({ format: "nox-plans", version: 1, exportedAt: "2026-11-30T21:00:00Z", plan: s.plan, savedPlans: s.savedPlans, dayTemplates: s.dayTemplates });
  const r = parseImport(file);
  assert.equal(r.plans.length, 1);
  assert.equal(r.plans[0].name, "Mein Gym Split");
  assertAlbertWeek(r.plans[0].days);
  assert.equal(r.plans[0].fingerprint, planFingerprint(s.plan as WorkoutDay[]));
});

test("Standardplan wird nicht als eigener Split angelegt; unlesbarer Plan wird aufgehoben statt gelöscht", () => {
  const s = migratePersisted({ plan: DEFAULT_PLAN }, 0);
  assert.equal((s.savedPlans as SavedPlan[]).length, 0);
  assert.equal(planFingerprint(DEFAULT_PLAN), DEFAULT_FINGERPRINT);
  const broken = migratePersisted({ plan: "kaputt", profile: { name: "X" } }, 0);
  assert.equal(broken.legacyPlanRaw, "kaputt");
  assert.equal(broken.plan, undefined, "Store behält dann den bisherigen Plan");
  assert.deepEqual(migratePersisted(null, 0).savedPlans, []);
  assert.throws(() => parseImport("kein json"), /gültiger/);
});
