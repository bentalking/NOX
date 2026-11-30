// AUTOMATISCH aus NOX-Android-Studio/web/src/lib/ai-json.ts erzeugt (Typen entfernt) – dort ändern.
/**
 * Robustes Auslesen von JSON aus KI-Antworten (ohne Abhängigkeiten – auch in Node-Tests nutzbar).
 * Kommt klar mit: <think>…</think>-Blöcken (Reasoning-Modelle), ```json-Fences, Text vor/nach dem JSON,
 * {"items":[…]}- oder […]-Antworten.
 */

/** Entfernt Reasoning-Blöcke (<think>, <thinking>, <reasoning>), auch unvollständig abgeschnittene. */
export function stripThinking(text        )         {
  let t = String(text ?? "");
  t = t.replace(/<(think|thinking|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  // offener Block ohne Ende (abgeschnitten) → alles ab dem Tag weg; nur schließender Tag → alles davor weg
  t = t.replace(/<(think|thinking|reasoning)\b[^>]*>[\s\S]*$/i, "");
  const close = t.search(/<\/(think|thinking|reasoning)>/i);
  if (close >= 0) t = t.slice(t.indexOf(">", close) + 1);
  return t.trim();
}

/** Findet den ersten vollständigen JSON-Wert ({…} oder […]) ab Position start (zählt Klammern, beachtet Strings). */
function scanBalanced(text        , start        )                {
  const open = text[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      depth--;
      if (depth === 0) return c === close ? text.slice(start, i + 1) : null;
    }
  }
  return null;
}

export function extractJson(text        )          {
  let t = stripThinking(text);
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    /* weiter suchen */
  }
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "{" && t[i] !== "[") continue;
    const cand = scanBalanced(t, i);
    if (!cand) continue;
    try {
      return JSON.parse(cand);
    } catch {
      /* nächster Kandidat */
    }
  }
  return null;
}

                                                                                                                    

/** Akzeptiert […] oder {"items":[…]} / {"foods":[…]} / {"lebensmittel":[…]} / einzelnes Objekt. */
export function normalizeFoodItems(raw         )               {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw                           ;
    raw = o.items ?? o.foods ?? o.lebensmittel ?? Object.values(o).find(Array.isArray) ?? (o.name ? [o] : null);
  }
  if (!Array.isArray(raw)) return [];
  const num = (v         ) => Math.max(0, Number(String(v ?? "").replace(",", ".").replace(/[^0-9.]/g, "")) || 0);
  const out               = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row                           ;
    const name = String(r.name ?? "").trim().slice(0, 60);
    if (!name) continue;
    out.push({
      name,
      grams: Math.round((num(r.grams) || 100) * 10) / 10,
      kcal: Math.round(num(r.kcal)),
      protein: Math.round(num(r.protein) * 10) / 10,
      carbs: Math.round(num(r.carbs) * 10) / 10,
      fat: Math.round(num(r.fat) * 10) / 10,
    });
  }
  return out;
}

export function parseFoodAnswer(content        )               {
  return normalizeFoodItems(extractJson(content));
}
