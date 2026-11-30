/** KI-Anbieter für Foto-Erkennung & Freitext (OpenAI-kompatible /chat/completions-APIs). Ohne Abhängigkeiten. */
export type AiProviderId = "groq" | "openrouter" | "openai";

export type AiProvider = {
  id: AiProviderId;
  label: string;
  badge: string;
  url: string;
  model: string;
  /** Kostenloser Check-Aufruf, ob der Key gültig ist */
  checkUrl: string;
  keysUrl: string;
  keysLabel: string;
  keyPlaceholder: string;
  /** zusätzliche Request-Felder (werden bei einem 400 automatisch weggelassen) */
  extra?: Record<string, unknown>;
  guide: string[];
  note: string;
};

export const AI_PROVIDERS: Record<AiProviderId, AiProvider> = {
  groq: {
    id: "groq",
    label: "Groq",
    badge: "kostenlos",
    url: "https://api.groq.com/openai/v1/chat/completions",
    model: "qwen/qwen3.8-27b",
    checkUrl: "https://api.groq.com/openai/v1/models",
    keysUrl: "https://console.groq.com/keys",
    keysLabel: "console.groq.com/keys",
    keyPlaceholder: "gsk_…",
    extra: { reasoning_effort: "none" },
    guide: [
      "console.groq.com öffnen und kostenlos anmelden (keine Kreditkarte nötig).",
      "Links auf „API Keys“ → „Create API Key“ tippen, Namen z. B. „NOX“.",
      "Den Key (beginnt mit „gsk_“) kopieren und hier einfügen.",
    ],
    note: "Kostenloses Kontingent: ca. 30 Fotos pro Minute bzw. 1.000 pro Tag (Groq-Limits, können sich ändern).",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    badge: "kostenlos",
    url: "https://openrouter.ai/api/v1/chat/completions",
    model: "google/gemma-4-31b-it:free",
    checkUrl: "https://openrouter.ai/api/v1/key",
    keysUrl: "https://openrouter.ai/settings/keys",
    keysLabel: "openrouter.ai/settings/keys",
    keyPlaceholder: "sk-or-…",
    guide: [
      "openrouter.ai öffnen und kostenlos anmelden.",
      "Unter „Settings → API Keys“ → „Create Key“ einen Key erstellen.",
      "Den Key (beginnt mit „sk-or-“) kopieren und hier einfügen.",
    ],
    note: "Kostenlose „:free“-Modelle: ca. 50 Anfragen pro Tag (OpenRouter-Limits, können sich ändern).",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    badge: "kostenpflichtig",
    url: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
    checkUrl: "https://api.openai.com/v1/models?limit=1",
    keysUrl: "https://platform.openai.com/api-keys",
    keysLabel: "platform.openai.com/api-keys",
    keyPlaceholder: "sk-…",
    guide: [
      "platform.openai.com öffnen und anmelden.",
      "Unter „API keys“ → „Create new secret key“ einen Key erstellen und etwas Guthaben aufladen.",
      "Den Key (beginnt mit „sk-“) kopieren und hier einfügen.",
    ],
    note: "Abrechnung direkt über dein OpenAI-Konto (meist unter 1 Cent pro Foto).",
  },
};

export const DEFAULT_PROVIDER: AiProviderId = "groq";
/** generische Key-Prüfung: 20–200 Zeichen aus A–Z a–z 0–9 _ - . */
export const AI_KEY_RE = /^[A-Za-z0-9_.-]{20,200}$/;
export const MODEL_RE = /^[A-Za-z0-9_.:/@-]{1,120}$/;

export function isProviderId(v: unknown): v is AiProviderId {
  return v === "groq" || v === "openrouter" || v === "openai";
}
