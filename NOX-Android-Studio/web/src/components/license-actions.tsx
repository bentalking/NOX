import { ClipboardPaste, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { APP_CONFIG } from "@/config/app-config";
import { apiPost, hasBackend } from "@/lib/api";
import { canRedeemLicenseCode, showCryptoCheckout, useLicenseStore } from "@/lib/license";
import { hapticSuccess, openExternal } from "@/lib/platform";

/** "nox abcd efgh jklm" → "NOX-ABCD-EFGH-JKLM" (beim Tippen/Einfügen) */
export function formatKeyInput(raw: string) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9.\-_]/g, "");
  if (clean.includes(".")) return raw.trim(); // signiertes Token (Fallback)
  if ("NOX-".startsWith(clean)) return clean; // tippt gerade "N", "NO", "NOX"
  const body = clean.replace(/-/g, "").replace(/^NOX/, "").slice(0, 12);
  const groups = body.match(/.{1,4}/g) ?? [];
  return body.length ? `NOX-${groups.join("-")}` : "";
}

const KEY_RE = /^NOX-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function KeyRedeemForm({ onDone }: { onDone?: () => void }) {
  const deviceKey = useLicenseStore((s) => s.deviceKey);
  const redeemToken = useLicenseStore((s) => s.redeemToken);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function paste() {
    try {
      const t = await navigator.clipboard.readText();
      if (t) setCode(formatKeyInput(t));
    } catch {
      toast.message("Einfügen nicht erlaubt – bitte lange ins Feld tippen → Einfügen");
    }
  }

  async function redeem() {
    const v = code.trim();
    if (!v) return;
    setBusy(true);
    try {
      if (v.includes(".") && redeemToken(v)) {
        void hapticSuccess();
        toast.success("Freigeschaltet!");
        onDone?.();
        return;
      }
      if (!KEY_RE.test(v)) throw new Error("Key hat das Format NOX-XXXX-XXXX-XXXX");
      if (!hasBackend()) throw new Error("Zum Einlösen wird eine Internetverbindung benötigt.");
      const res = await apiPost<{ licenseToken: string }>("/v1/license/redeem", { code: v, deviceKey });
      if (!redeemToken(res.licenseToken)) throw new Error("Key konnte nicht geprüft werden");
      void hapticSuccess();
      toast.success("Key eingelöst – NOX ist dauerhaft freigeschaltet!");
      onDone?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Key ungültig");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Du hast einen Lizenz-Key (z. B. von der Bezahlseite oder aus einem Giveaway)? Gib ihn hier ein – er schaltet NOX
        auf diesem Gerät dauerhaft frei.
      </p>
      <div className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(formatKeyInput(e.target.value))}
          placeholder="NOX-XXXX-XXXX-XXXX"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          className="h-12 text-center font-mono text-base tracking-widest"
          aria-label="Lizenz-Key"
        />
        <Button variant="secondary" className="h-12 px-3" onClick={paste} aria-label="Einfügen">
          <ClipboardPaste className="size-4" />
        </Button>
      </div>
      <Button size="lg" onClick={redeem} disabled={busy || !code.trim()}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Einlösen
      </Button>
      {showCryptoCheckout() ? (
        <p className="text-center text-[11px] text-subtle">
          Noch keinen Key?{" "}
          <button type="button" className="underline" onClick={() => openExternal(APP_CONFIG.payPageUrl)}>
            Hier mit SOL/USDC kaufen
          </button>
        </p>
      ) : null}
    </div>
  );
}

export function AdminLoginForm({ onDone }: { onDone?: () => void }) {
  const deviceKey = useLicenseStore((s) => s.deviceKey);
  const redeemToken = useLicenseStore((s) => s.redeemToken);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (!hasBackend()) throw new Error("Kein Server konfiguriert.");
      const res = await apiPost<{ licenseToken: string }>("/v1/admin/unlock", { username, password, deviceKey });
      if (!redeemToken(res.licenseToken)) throw new Error("Antwort des Servers ungültig");
      setPassword("");
      void hapticSuccess();
      toast.success("Admin – dieses Gerät ist dauerhaft freigeschaltet.");
      onDone?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Login fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={login}>
      <p className="text-sm text-muted">Nur für den Betreiber. Schaltet dieses Gerät dauerhaft frei; das Passwort wird nicht gespeichert.</p>
      <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Benutzername" autoComplete="username" autoCapitalize="none" className="h-12" />
      <Input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Passwort" type="password" autoComplete="current-password" className="h-12" />
      <Button size="lg" type="submit" disabled={busy || !username || !password}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Anmelden & freischalten
      </Button>
    </form>
  );
}

export function KeyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Key eingeben">
        <KeyRedeemForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function AdminDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Admin-Login">
        <AdminLoginForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Key-Eingabe & Admin-Login sind in iOS-Store-Builds ausgeblendet (Apple 3.1.1). */
export const licenseKeysAllowed = canRedeemLicenseCode;
