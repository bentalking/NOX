import { Check, Crown, KeyRound, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CryptoCheckout } from "@/components/crypto-checkout";
import { Button } from "@/components/ui/button";
import { AdminDialog, KeyRedeemForm } from "@/components/license-actions";
import { APP_CONFIG } from "@/config/app-config";
import { getLifetimeProduct, iapAvailable, purchaseLifetime, restorePurchases } from "@/lib/iap";
import { canRedeemLicenseCode, showCryptoCheckout, useLicenseStatus, useLicenseStore } from "@/lib/license";
import { openExternal } from "@/lib/platform";

const FEATURES = [
  "Essen per Suche, Barcode & Foto erkennen",
  "Plan-Konfigurator & unbegrenzte Pläne",
  "XP, Level, Streaks & Abzeichen",
  "Alle Daten bleiben auf deinem Gerät",
];

export function PaywallContent({ onClose }: { onClose?: () => void }) {
  const status = useLicenseStatus();
  const deviceKey = useLicenseStore((s) => s.deviceKey);
  const setLifetime = useLicenseStore((s) => s.setLifetime);
  const [price, setPrice] = useState<string>(`${APP_CONFIG.pricing.lifetimeEur.toFixed(2).replace(".", ",")} €`);
  const [busy, setBusy] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  useEffect(() => {
    if (!iapAvailable() || !deviceKey) return;
    getLifetimeProduct(deviceKey)
      .then((p) => p && setPrice(p.priceString))
      .catch(() => undefined);
  }, [deviceKey]);

  async function buy() {
    setBusy(true);
    try {
      if (await purchaseLifetime(deviceKey)) {
        setLifetime("iap");
        toast.success("Danke! NOX ist dauerhaft freigeschaltet.");
        onClose?.();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/cancel/i.test(msg)) toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    try {
      if (await restorePurchases(deviceKey)) {
        setLifetime("iap");
        toast.success("Kauf wiederhergestellt");
        onClose?.();
      } else toast.message("Kein Kauf gefunden");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Wiederherstellen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-fg">
          <Crown className="size-7" />
        </div>
        <h2 className="mt-3 font-heading text-2xl font-semibold">
          {status.kind === "lifetime" ? "NOX Lifetime aktiv" : status.kind === "expired" ? "Deine Testphase ist vorbei" : "NOX Lifetime"}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {status.kind === "trial"
            ? `Noch ${status.daysLeft} ${status.daysLeft === 1 ? "Tag" : "Tage"} kostenlos. Danach einmalig ${price} – kein Abo.`
            : status.kind === "lifetime"
              ? "Danke für deine Unterstützung!"
              : `Einmalig ${price}, dauerhaft freigeschaltet. Kein Abo, keine versteckten Kosten.`}
        </p>
      </div>

      <ul className="space-y-2">
        {FEATURES.map((f) => (
          <li key={f} className="flex items-center gap-2.5 text-sm">
            <span className="flex size-5 items-center justify-center rounded-full bg-ok/15 text-ok">
              <Check className="size-3.5" />
            </span>
            {f}
          </li>
        ))}
      </ul>

      {status.kind !== "lifetime" ? (
        <>
          {iapAvailable() ? (
            <>
              <Button size="lg" onClick={buy} disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Crown className="size-4" />}
                Für {price} freischalten
              </Button>
              <button type="button" onClick={restore} disabled={busy} className="flex items-center justify-center gap-1.5 text-xs text-muted">
                <RotateCcw className="size-3.5" /> Kauf wiederherstellen
              </button>
            </>
          ) : null}

          {canRedeemLicenseCode() ? (
            showCode ? (
              <div className="rounded-2xl bg-surface-2/60 p-3">
                <KeyRedeemForm onDone={() => onClose?.()} />
              </div>
            ) : (
              <Button variant="outline" size="lg" onClick={() => setShowCode(true)}>
                <KeyRound className="size-4" /> Key eingeben
              </Button>
            )
          ) : null}
          {showCryptoCheckout() ? (
            <div className="rounded-2xl bg-surface-2/60 p-3">
              <p className="mb-2 text-xs font-semibold text-muted">Mit Krypto bezahlen (Solana)</p>
              <CryptoCheckout onDone={() => onClose?.()} />
            </div>
          ) : null}

        </>
      ) : null}

      <p className="text-center text-[11px] leading-relaxed text-subtle">
        Einmalkauf ohne Abo. Bei Store-Käufen erfolgt die Abrechnung über dein Google-/Apple-Konto.{" "}
        <button type="button" className="underline" onClick={() => openExternal(APP_CONFIG.termsUrl)}>
          AGB
        </button>{" "}
        ·{" "}
        <button type="button" className="underline" onClick={() => openExternal(APP_CONFIG.privacyPolicyUrl)}>
          Datenschutz
        </button>
      </p>
      {status.kind === "expired" ? (
        <p className="text-center text-[11px] text-subtle">
          Deine Daten bleiben erhalten. Unter „Profil“ kannst du sie jederzeit exportieren.
        </p>
      ) : null}
      {canRedeemLicenseCode() && status.kind !== "lifetime" ? (
        <button type="button" onClick={() => setAdminOpen(true)} className="text-center text-[11px] text-subtle underline-offset-2 hover:underline">
          Admin-Login
        </button>
      ) : null}
      <AdminDialog open={adminOpen} onOpenChange={(o) => { setAdminOpen(o); if (!o && useLicenseStore.getState().lifetimeSource) onClose?.(); }} />
    </div>
  );
}
