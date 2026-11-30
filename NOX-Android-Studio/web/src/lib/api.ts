import { APP_CONFIG } from "@/config/app-config";

export function hasBackend() {
  return Boolean(APP_CONFIG.apiBaseUrl);
}

export async function apiPost<T>(path: string, body: unknown, timeoutMs = 15000): Promise<T> {
  if (!hasBackend()) throw new Error("Kein Server konfiguriert.");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${APP_CONFIG.apiBaseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error || `Serverfehler ${res.status}`);
    return data;
  } finally {
    clearTimeout(t);
  }
}

export async function apiGet<T>(path: string): Promise<T> {
  if (!hasBackend()) throw new Error("Kein Server konfiguriert.");
  const res = await fetch(`${APP_CONFIG.apiBaseUrl.replace(/\/$/, "")}${path}`);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Serverfehler ${res.status}`);
  return data;
}
