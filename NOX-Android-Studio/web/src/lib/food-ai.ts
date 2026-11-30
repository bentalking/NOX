import type { ParsedFood } from "@/lib/food-parser";
import { chatCompletion } from "@/lib/ai-client";
import { parseFoodAnswer } from "@/lib/ai-json";
import type { AiConfig } from "@/lib/ai-key";

const SYSTEM = `Du bist ein präziser Ernährungs-Assistent für eine deutsche Fitness-App.
Der User beschreibt was er gegessen hat. Antworte NUR mit validem JSON {"items":[...]} – kein Markdown, kein Text, keine Gedankengänge.
Jedes Objekt: {"name": string, "grams": number, "kcal": number, "protein": number, "carbs": number, "fat": number}
- name: kurzer deutscher Name
- grams: geschätzte Menge in Gramm
- kcal, protein, carbs, fat: realistische Werte für diese Menge
Wenn unklar: sinnvolle Standardportion annehmen.
Beispiel: {"items":[{"name":"Hähnchenbrust","grams":200,"kcal":220,"protein":46,"carbs":0,"fat":4}]}`;

const VISION_SYSTEM = `Du analysierst ein Foto einer Mahlzeit für eine deutsche Fitness-App.
Antworte NUR mit validem JSON {"items":[...]} – kein Markdown, kein Text, keine Gedankengänge.
Jedes Objekt: {"name": string, "grams": number, "kcal": number, "protein": number, "carbs": number, "fat": number}
- name: kurzer deutscher Name des erkannten Lebensmittels
- grams: geschätzte Portionsgröße in Gramm
- kcal, protein, carbs, fat: realistische Werte für diese Portion
Schätze realistisch anhand sichtbarer Mengen. Mehrere Lebensmittel als separate Einträge.
Wenn kein Essen erkennbar ist: {"items":[]}
Beispiel: {"items":[{"name":"Reis","grams":180,"kcal":230,"protein":5,"carbs":50,"fat":1},{"name":"Hähnchen","grams":150,"kcal":165,"protein":31,"carbs":0,"fat":4}]}`;

function toParsed(content: string, emptyMsg: string): ParsedFood[] {
  const items = parseFoodAnswer(content);
  if (!items.length) throw new Error(emptyMsg);
  return items;
}

/** Freitext („200 g Hähnchen mit Reis“) → Lebensmittel, über den gewählten KI-Anbieter. */
export async function analyzeFoodWithAI(text: string, cfg: AiConfig): Promise<ParsedFood[]> {
  const content = await chatCompletion(
    cfg,
    [
      { role: "system", content: SYSTEM },
      { role: "user", content: text },
    ],
    { maxTokens: 600 },
  );
  return toParsed(content, "Keine Lebensmittel erkannt.");
}

/** Foto → Lebensmittel, direkt beim gewählten KI-Anbieter (Bild als base64-data-URL). */
export async function analyzeFoodPhotoWithAI(dataUrl: string, cfg: AiConfig): Promise<ParsedFood[]> {
  const content = await chatCompletion(
    cfg,
    [
      { role: "system", content: VISION_SYSTEM },
      {
        role: "user",
        content: [
          { type: "text", text: "Was ist auf dem Teller? Schätze Portionsgrößen und Nährwerte. Antworte nur mit JSON." },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
    { maxTokens: 800 },
  );
  return toParsed(content, "Keine Lebensmittel auf dem Foto erkannt.");
}

/** Convert File/Blob to compressed data URL for vision API */
export async function fileToDataUrl(file: Blob, maxSide = 768): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Canvas nicht verfügbar.");
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.72);
}
