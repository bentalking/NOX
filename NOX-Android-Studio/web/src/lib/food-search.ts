/**
 * Einheitliche Lebensmittel-Suche über mehrere Quellen:
 *  1. Eigene Lebensmittel + zuletzt genutzte (offline)
 *  2. NOX Offline-DB (~400 Lebensmittel, deutsch)
 *  3. Open Food Facts (3 Mio.+ Markenprodukte weltweit, kein Key)
 *  4. USDA FoodData Central (Grundnahrungsmittel, englisch, Key konfigurierbar)
 * Alle Werte werden pro 100 g geführt; die Gramm-Menge fragt die App IMMER ab.
 */
import { APP_CONFIG } from "@/config/app-config";
import { searchFoods } from "@/lib/food-parser";
import type { FoodItem } from "@/lib/types";
import { round0, round1 } from "@/lib/utils";

export type FoodSource = "local" | "custom" | "off" | "usda" | "ai";

export type FoodCandidate = FoodItem & {
  id: string;
  source: FoodSource;
  brand?: string;
  servingGrams?: number;
  barcode?: string;
  imageUrl?: string;
};

export type Portion = { grams: number; kcal: number; protein: number; carbs: number; fat: number };

export function portionFor(c: Pick<FoodItem, "kcal" | "protein" | "carbs" | "fat">, grams: number): Portion {
  const f = Math.max(0, grams) / 100;
  return {
    grams: round1(grams),
    kcal: round0(c.kcal * f),
    protein: round1(c.protein * f),
    carbs: round1(c.carbs * f),
    fat: round1(c.fat * f),
  };
}

export const SOURCE_LABEL: Record<FoodSource, string> = {
  local: "NOX",
  custom: "Eigene",
  off: "Open Food Facts",
  usda: "USDA",
  ai: "KI-Schätzung",
};

function fold(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

export function localCandidates(query: string, extra: FoodCandidate[] = [], limit = 12): FoodCandidate[] {
  const q = fold(query);
  const mine = extra.filter((c) => !q || fold(c.name).includes(q) || c.aliases.some((a) => fold(a).includes(q)));
  const db = searchFoods(query, limit).map<FoodCandidate>((f) => ({ ...f, id: `local:${f.name}`, source: "local" }));
  const seen = new Set<string>();
  return [...mine, ...db]
    .filter((c) => {
      const k = fold(c.name);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
}

/* ---------------- Open Food Facts ---------------- */

type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  brands?: string | string[];
  serving_size?: string;
  serving_quantity?: number | string;
  image_front_small_url?: string;
  nutriments?: Record<string, number | string | undefined>;
};

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

function offToCandidate(p: OffProduct): FoodCandidate | null {
  const n = p.nutriments ?? {};
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal == null) {
    const kj = num(n["energy-kj_100g"]) ?? num(n["energy_100g"]);
    if (kj != null) kcal = kj / 4.184;
  }
  const protein = num(n.proteins_100g);
  if (kcal == null && protein == null) return null;
  const name = (p.product_name_de || p.product_name || "").trim();
  if (!name) return null;
  const serving = num(p.serving_quantity) ?? (p.serving_size?.match(/(\d+(?:[.,]\d+)?)\s*(g|ml)/i)?.[1] ? num(p.serving_size!.match(/(\d+(?:[.,]\d+)?)\s*(g|ml)/i)![1]) : null);
  return {
    id: `off:${p.code ?? name}`,
    source: "off",
    name: name.slice(0, 60),
    brand: (Array.isArray(p.brands) ? p.brands[0] : p.brands?.split(",")[0])?.trim() || undefined,
    aliases: [],
    kcal: round0(kcal ?? 0),
    protein: round1(protein ?? 0),
    carbs: round1(num(n.carbohydrates_100g) ?? 0),
    fat: round1(num(n.fat_100g) ?? 0),
    servingGrams: serving && serving > 0 && serving < 2000 ? serving : undefined,
    barcode: p.code,
    imageUrl: p.image_front_small_url,
  };
}

const OFF_FIELDS = "code,product_name,product_name_de,brands,serving_size,serving_quantity,nutriments,image_front_small_url";

async function fetchJson<T>(url: string, timeoutMs = 9000): Promise<T | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function searchOff(query: string, limit = 10): Promise<FoodCandidate[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const clean = (list: OffProduct[] | undefined) =>
    (list ?? [])
      .map(offToCandidate)
      .filter((c): c is FoodCandidate => Boolean(c && c.kcal > 0))
      .slice(0, limit);

  // 1) Neue Such-API (search-a-licious, schnell, Elasticsearch)
  const modern = await fetchJson<{ hits?: OffProduct[] }>(
    `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&langs=de,en&page_size=${limit * 2}&fields=${OFF_FIELDS}`,
  );
  const a = clean(modern?.hits);
  if (a.length) return a;

  // 2) Fallback: klassische Suche
  const legacy = await fetchJson<{ products?: OffProduct[] }>(
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}` +
      `&search_simple=1&action=process&json=1&lc=de&cc=de&page_size=${limit * 2}&fields=${OFF_FIELDS}`,
  );
  return clean(legacy?.products);
}

export async function lookupBarcode(code: string): Promise<FoodCandidate | null> {
  const clean = code.replace(/\D/g, "");
  if (clean.length < 6) return null;
  const data = await fetchJson<{ status?: number; product?: OffProduct }>(
    `https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=${OFF_FIELDS}`,
  );
  if (!data || data.status !== 1 || !data.product) return null;
  return offToCandidate({ ...data.product, code: clean });
}

/* ---------------- USDA FoodData Central ---------------- */

type UsdaFood = {
  fdcId: number;
  description: string;
  brandOwner?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  foodNutrients?: { nutrientNumber?: string; nutrientName?: string; unitName?: string; value?: number }[];
};

function usdaNutrient(f: UsdaFood, numbers: string[]): number | null {
  for (const n of f.foodNutrients ?? []) {
    if (n.nutrientNumber && numbers.includes(n.nutrientNumber) && typeof n.value === "number") {
      if (n.nutrientNumber === "268") return n.value / 4.184; // kJ → kcal
      return n.value;
    }
  }
  return null;
}

export async function searchUsda(query: string, limit = 6): Promise<FoodCandidate[]> {
  const key = APP_CONFIG.food.usdaApiKey;
  const q = query.trim();
  if (!key || q.length < 2) return [];
  const url =
    `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}` +
    `&query=${encodeURIComponent(q)}&pageSize=${limit}&dataType=${encodeURIComponent("Foundation,SR Legacy,Survey (FNDDS)")}`;
  const data = await fetchJson<{ foods?: UsdaFood[] }>(url);
  return (data?.foods ?? [])
    .map<FoodCandidate | null>((f) => {
      const kcal = usdaNutrient(f, ["208", "957", "958", "268"]);
      if (kcal == null) return null;
      return {
        id: `usda:${f.fdcId}`,
        source: "usda",
        name: f.description.charAt(0) + f.description.slice(1).toLowerCase(),
        aliases: [],
        kcal: round0(kcal),
        protein: round1(usdaNutrient(f, ["203"]) ?? 0),
        carbs: round1(usdaNutrient(f, ["205"]) ?? 0),
        fat: round1(usdaNutrient(f, ["204"]) ?? 0),
        servingGrams: f.servingSizeUnit?.toLowerCase() === "g" ? f.servingSize : undefined,
      };
    })
    .filter((c): c is FoodCandidate => Boolean(c));
}

/** Online-Suche (OFF + USDA parallel), dedupliziert */
export async function searchOnline(query: string): Promise<FoodCandidate[]> {
  const [off, usda] = await Promise.all([searchOff(query, 10), searchUsda(query, 5)]);
  const seen = new Set<string>();
  return [...off, ...usda].filter((c) => {
    const k = `${fold(c.name)}|${c.brand ?? ""}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
