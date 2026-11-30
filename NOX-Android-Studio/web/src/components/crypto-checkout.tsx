import QRCode from "qrcode";
import { App } from "@capacitor/app";
import { Check, Copy, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { APP_CONFIG } from "@/config/app-config";
import { apiGet, apiPost, hasBackend } from "@/lib/api";
import { useLicenseStore } from "@/lib/license";
import { hapticSuccess, isNative } from "@/lib/platform";
import { cn } from "@/lib/utils";

type Asset = (typeof APP_CONFIG.crypto.assets)[number];

type Quote = {
  reference: string;
  recipient: string;
  amount: string;
  asset: Asset;
  splToken?: string;
  expiresAt: number;
  solanaPayUrl: string;
  eur: number;
};

type Status = { status: "pending" | "confirmed" | "underpaid" | "expired"; licenseToken?: string; licenseCode?: string; retry?: boolean };

const PENDING_KEY = "nox-pending-quote-v1";
const LATE_MS = 7 * 86_400_000; // Server erkennt Zahlungen bis 7 Tage nach Ablauf

function loadPending(deviceKey: string): Quote | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null") as (Quote & { deviceKey?: string }) | null;
    if (!raw || raw.deviceKey !== deviceKey || Date.now() > raw.expiresAt + LATE_MS) return null;
    return raw;
  } catch {
    return null;
  }
}

/**
 * Krypto-Checkout – NUR im Direct-/Sideload-Build (VITE_DISTRIBUTION=direct) bzw. Web.
 * Store-Builds blenden ihn aus (showCryptoCheckout()).
 *
 * Ablauf: Live-Preis → Angebot mit eindeutiger Solana-Pay-reference → QR-Code (jede Solana-Wallet) +
 * Adresse zum Kopieren → App fragt alle 4 s den Server → Server prüft on-chain (finalized, Empfänger,
 * Mint, Betrag) → signiertes Token → App ist automatisch freigeschaltet. Kein Key nötig.
 */
export function CryptoCheckout({ onDone }: { onDone: () => void }) {
  const deviceKey = useLicenseStore((s) => s.deviceKey);
  const redeemToken = useLicenseStore((s) => s.redeemToken);
  const [asset, setAsset] = useState<Asset>("USDC");
  const [prices, setPrices] = useState<Partial<Record<Asset, string>>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [status, setStatus] = useState<Status["status"]>("pending");
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [copied, setCopied] = useState<"addr" | "amount" | null>(null);
  const doneRef = useRef(false);

  // offenes Angebot nach App-Neustart / Wallet-Wechsel fortsetzen
  useEffect(() => {
    if (deviceKey && !quote) {
      const p = loadPending(deviceKey);
      if (p) setQuote(p);
    }
  }, [deviceKey, quote]);

  // Live-Preis (5 € in SOL / USDC)
  useEffect(() => {
    if (!hasBackend() || quote) return;
    let alive = true;
    const load = () =>
      apiGet<{ SOL: string; USDC: string }>("/v1/pay/price")
        .then((p) => alive && setPrices({ SOL: p.SOL, USDC: p.USDC }))
        .catch(() => undefined);
    void load();
    const iv = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [quote]);

  const check = useCallback(async () => {
    if (!quote || doneRef.current) return;
    try {
      const st = await apiGet<Status>(`/v1/pay/status?reference=${encodeURIComponent(quote.reference)}`);
      setStatus(st.status);
      if (st.status === "confirmed" && st.licenseToken && !doneRef.current) {
        doneRef.current = true;
        localStorage.removeItem(PENDING_KEY);
        if (redeemToken(st.licenseToken)) {
          void hapticSuccess();
          toast.success("Zahlung bestätigt – NOX ist dauerhaft freigeschaltet!");
          onDone();
        } else if (st.licenseCode) {
          toast.message(`Zahlung bestätigt. Dein Lizenz-Key: ${st.licenseCode}`, { duration: 30_000 });
        }
      }
      if (st.status === "expired") localStorage.removeItem(PENDING_KEY);
    } catch {
      /* offline → weiter versuchen */
    }
  }, [quote, redeemToken, onDone]);

  useEffect(() => {
    if (!quote) return;
    void QRCode.toDataURL(quote.solanaPayUrl, { margin: 1, width: 280, errorCorrectionLevel: "M" }).then(setQr);
    void check();
    const iv = window.setInterval(check, 4000);
    const onVis = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVis);
    let sub: { remove: () => void } | undefined;
    if (isNative()) void App.addListener("resume", () => void check()).then((h) => (sub = h));
    return () => {
      window.clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
      sub?.remove();
    };
  }, [quote, check]);

  if (!hasBackend()) {
    return <div className="rounded-xl bg-surface-2 p-3 text-xs text-muted">Krypto-Zahlung ist gerade nicht verfügbar (kein Server).</div>;
  }

  async function start() {
    setBusy(true);
    try {
      const q = await apiPost<Quote>("/v1/pay/quote", { asset, deviceKey });
      localStorage.setItem(PENDING_KEY, JSON.stringify({ ...q, deviceKey }));
      doneRef.current = false;
      setStatus("pending");
      setQuote(q);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Angebot konnte nicht erstellt werden");
    } finally {
      setBusy(false);
    }
  }

  function copy(text: string, what: "addr" | "amount") {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1800);
    });
  }

  function cancel() {
    localStorage.removeItem(PENDING_KEY);
    setQuote(null);
    setQr("");
  }

  if (quote) {
    const expired = Date.now() > quote.expiresAt;
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-xs text-muted">Scanne den QR-Code mit deiner Solana-Wallet (z. B. Phantom, Solflare, Backpack):</p>
        {qr ? <img src={qr} alt="Solana-Pay-QR-Code" className="size-56 rounded-2xl bg-white p-2" /> : <div className="size-56 animate-pulse rounded-2xl bg-surface-2" />}
        <button type="button" onClick={() => copy(quote.amount, "amount")} className="flex items-center gap-2 font-heading text-2xl font-semibold tabular-nums">
          {quote.amount} {quote.asset === "USDC" ? "USDC" : "SOL"}
          {copied === "amount" ? <Check className="size-4 text-ok" /> : <Copy className="size-4 text-muted" />}
        </button>
        <p className="-mt-2 text-xs text-muted">
          = {quote.eur.toFixed(2).replace(".", ",")} € · {quote.asset === "USDC" ? "USDC im Solana-Netzwerk" : "Solana (SOL)"}
        </p>
        <div className="w-full">
          <p className="mb-1 text-left text-[11px] font-semibold text-muted">Oder manuell an diese Adresse senden:</p>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-left font-mono text-[11px] break-all"
            onClick={() => copy(quote.recipient, "addr")}
          >
            <span>{quote.recipient}</span>
            {copied === "addr" ? <Check className="size-4 shrink-0 text-ok" /> : <Copy className="size-4 shrink-0" />}
          </button>
        </div>
        {status === "underpaid" ? (
          <p className="w-full rounded-xl bg-warn/15 p-2.5 text-xs text-warn">
            Zahlung gefunden, aber der Betrag ist zu niedrig. Bitte den fehlenden Betrag nachsenden (per QR-Code) oder den
            Support kontaktieren.
          </p>
        ) : status === "expired" ? (
          <p className="w-full rounded-xl bg-danger/15 p-2.5 text-xs text-danger">Angebot abgelaufen – bitte neu starten.</p>
        ) : (
          <p className="flex items-center gap-2 text-xs text-muted">
            <Loader2 className="size-3.5 animate-spin" /> Warte auf Bestätigung … wird automatisch freigeschaltet
          </p>
        )}
        <p className="text-[11px] leading-snug text-subtle">
          {expired
            ? "Der Preis-Zeitraum ist abgelaufen – eine bereits gesendete Zahlung wird trotzdem noch bis zu 7 Tage erkannt."
            : `Preis gültig bis ${new Date(quote.expiresAt).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr. `}
          Am sichersten per QR-Code bezahlen – dann wird die Zahlung automatisch zugeordnet. Genau den Betrag senden, nur
          über das Solana-Netzwerk.
        </p>
        <div className="flex gap-4 text-xs text-muted">
          <button type="button" className="flex items-center gap-1" onClick={() => void check()}>
            <RefreshCw className="size-3.5" /> Jetzt prüfen
          </button>
          <button type="button" className="underline" onClick={cancel}>
            Neu starten
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {APP_CONFIG.crypto.assets.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => setAsset(a)}
            className={cn(
              "flex h-14 flex-col items-center justify-center rounded-xl text-sm font-semibold shadow-[var(--shadow-border)]",
              asset === a ? "bg-primary text-primary-fg" : "bg-surface-2",
            )}
          >
            {a === "USDC" ? "USDC (Solana)" : "SOL"}
            <span className="text-[11px] font-normal opacity-75 tabular-nums">{prices[a] ? `≈ ${prices[a]} ${a}` : "Kurs lädt …"}</span>
          </button>
        ))}
      </div>
      <label className="flex items-start gap-2 text-[11px] leading-snug text-muted">
        <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          Ich stimme zu, dass NOX sofort nach Zahlungseingang freigeschaltet wird, und weiß, dass mein Widerrufsrecht
          damit erlischt (§ 356 Abs. 5 BGB). Es gelten die{" "}
          <a className="underline" href={APP_CONFIG.termsUrl} target="_blank" rel="noreferrer">
            AGB
          </a>
          .
        </span>
      </label>
      <Button onClick={start} disabled={busy || !consent || !deviceKey}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : null}
        Mit {asset} bezahlen ({APP_CONFIG.pricing.lifetimeEur} €)
      </Button>
    </div>
  );
}
