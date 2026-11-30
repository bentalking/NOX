import QRCode from "qrcode";
import { Copy, ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { APP_CONFIG } from "@/config/app-config";
import { apiGet, apiPost, hasBackend } from "@/lib/api";
import { useLicenseStore } from "@/lib/license";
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

/**
 * Krypto-Checkout (nur Direct-/Web-Build – NICHT in Store-Builds anzeigen!).
 * Zahlung per Solana Pay (SOL oder USDC-SPL) an die konfigurierte Adresse.
 * Der Server erkennt die Zahlung über die "reference" on-chain und stellt ein
 * signiertes Lizenz-Token für dieses Gerät aus.
 */
export function CryptoCheckout({ onDone }: { onDone: () => void }) {
  const deviceKey = useLicenseStore((s) => s.deviceKey);
  const redeemToken = useLicenseStore((s) => s.redeemToken);
  const [asset, setAsset] = useState<Asset>("USDC");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    if (!quote) return;
    void QRCode.toDataURL(quote.solanaPayUrl, { margin: 1, width: 240 }).then(setQr);
    const iv = window.setInterval(async () => {
      try {
        const st = await apiGet<{ status: string; licenseToken?: string; licenseCode?: string }>(
          `/v1/pay/status?reference=${encodeURIComponent(quote.reference)}`,
        );
        if (st.status === "confirmed" && st.licenseToken) {
          window.clearInterval(iv);
          if (redeemToken(st.licenseToken)) {
            toast.success("Zahlung bestätigt – NOX ist dauerhaft freigeschaltet!");
            onDone();
          } else if (st.licenseCode) {
            toast.message(`Dein Lizenz-Code: ${st.licenseCode}`);
          }
        }
      } catch {
        /* weiter pollen */
      }
    }, 5000);
    return () => window.clearInterval(iv);
  }, [quote, redeemToken, onDone]);

  if (!hasBackend()) {
    return (
      <div className="rounded-xl bg-surface-2 p-3 text-xs text-muted">
        Krypto-Zahlung ist noch nicht aktiv (Server nicht konfiguriert). Empfänger: {APP_CONFIG.crypto.solanaReceiver}
      </div>
    );
  }

  async function start() {
    setBusy(true);
    try {
      const q = await apiPost<Quote>("/v1/pay/quote", { asset, deviceKey });
      setQuote(q);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Angebot konnte nicht erstellt werden");
    } finally {
      setBusy(false);
    }
  }

  if (quote) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        {qr ? <img src={qr} alt="Solana Pay QR-Code" className="size-52 rounded-xl bg-white p-2" /> : null}
        <p className="font-heading text-2xl font-semibold tabular-nums">
          {quote.amount} {quote.asset}
        </p>
        <p className="text-xs text-muted">≈ {quote.eur.toFixed(2)} € · gültig bis {new Date(quote.expiresAt).toLocaleTimeString("de-DE")}</p>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-left text-xs break-all"
          onClick={() => {
            void navigator.clipboard?.writeText(quote.recipient);
            toast.success("Adresse kopiert");
          }}
        >
          <span>{quote.recipient}</span>
          <Copy className="size-4 shrink-0" />
        </button>
        <Button className="w-full" onClick={() => (window.location.href = quote.solanaPayUrl)}>
          <ExternalLink className="size-4" /> In Wallet öffnen (Phantom, Solflare…)
        </Button>
        <p className="flex items-center gap-2 text-xs text-muted">
          <Loader2 className="size-3.5 animate-spin" /> Warte auf Bestätigung im Netzwerk…
        </p>
        <p className="text-[11px] text-subtle">
          Wichtig: Bitte über den QR-Code / Wallet-Link zahlen und genau den angezeigten Betrag senden, nur über das
          Solana-Netzwerk. Andere Netzwerke gehen verloren.
        </p>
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
              "h-11 rounded-lg text-sm font-semibold shadow-[var(--shadow-border)]",
              asset === a ? "bg-primary text-primary-fg" : "bg-surface-2",
            )}
          >
            {a === "USDC" ? "USDC (Solana)" : "SOL"}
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
