/** Direkter Aufruf des gewählten KI-Anbieters (OpenAI-kompatibel) – vom Gerät aus, mit dem Key des Kunden. */
// relative .ts-Importe, damit die Datei auch direkt in Node-Tests läuft (node --test)
import { AI_PROVIDERS } from "./ai-providers.ts";
import type { AiConfig } from "./ai-key.ts";

export class AiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export class MissingAiKeyError extends AiError {
  constructor() {
    super("Foto-Erkennung braucht einen KI-Key (Profil → KI-Anbieter). Groq ist kostenlos. Barcode & Suche funktionieren ohne Key.");
  }
}

function errorFor(status: number, label: string) {
  // Upstream-Text bewusst nicht übernehmen (kann Teile des Keys enthalten)
  if (status === 401 || status === 403) return new AiError(`${label} hat deinen KI-Key abgelehnt – bitte unter Profil → KI-Anbieter prüfen.`, status);
  if (status === 402) return new AiError(`${label}: kein Guthaben bzw. kostenloses Kontingent aufgebraucht.`, status);
  if (status === 429) return new AiError(`${label}: Limit erreicht (kostenloses Kontingent) – kurz warten und erneut versuchen.`, status);
  if (status === 404) return new AiError(`${label}: Modell nicht gefunden – unter Profil → KI-Anbieter → Erweitert prüfen.`, status);
  return new AiError(`${label}: Fehler ${status} – bitte später erneut versuchen.`, status);
}

type Msg = { role: "system" | "user"; content: unknown };

/**
 * Sendet eine Chat-Anfrage und liefert den Antworttext.
 * Erst mit JSON-Modus + Anbieter-Extras; antwortet der Anbieter mit 400/422 (z. B. JSON-Modus/Parameter
 * nicht unterstützt), wird einmal ohne diese Felder wiederholt.
 */
export async function chatCompletion(cfg: AiConfig, messages: Msg[], opts: { maxTokens?: number; json?: boolean } = {}) {
  if (!cfg.key) throw new MissingAiKeyError();
  const label = AI_PROVIDERS[cfg.provider]?.label ?? "KI-Anbieter";
  const base = { model: cfg.model, temperature: 0.2, max_tokens: opts.maxTokens ?? 800, messages };
  const attempts = [
    { ...base, ...(opts.json !== false ? { response_format: { type: "json_object" } } : {}), ...(cfg.extra ?? {}) },
    base,
  ];
  let last: AiError | null = null;
  for (let i = 0; i < attempts.length; i++) {
    let res: Response;
    try {
      res = await fetch(cfg.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify(attempts[i]),
      });
    } catch {
      throw new AiError(`${label} nicht erreichbar – Internetverbindung prüfen.`);
    }
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { choices?: { message?: { content?: unknown } }[] };
      const c = data.choices?.[0]?.message?.content;
      // manche Anbieter liefern content als Teile-Array
      return Array.isArray(c) ? c.map((p) => (typeof p === "string" ? p : (p?.text ?? ""))).join("") : String(c ?? "");
    }
    last = errorFor(res.status, label);
    if (!(res.status === 400 || res.status === 422) || i === attempts.length - 1) break;
  }
  throw last ?? new AiError("KI-Anfrage fehlgeschlagen.");
}
