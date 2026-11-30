import { Crown, Dumbbell, House, UserRound, Utensils } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useOpenAiKey } from "@/lib/openai-key";
import { Dashboard } from "@/components/dashboard";
import { FoodView } from "@/components/food-view";
import { LevelChip } from "@/components/gamification-ui";
import { PaywallContent } from "@/components/paywall";
import { PlanView } from "@/components/plan-view";
import { RewardOverlay } from "@/components/reward-overlay";
import { StatsView } from "@/components/stats-view";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { APP_CONFIG } from "@/config/app-config";
import { ACCENT_PRESETS, THEME_PRESETS } from "@/lib/defaults";
import { msUntilMidnight, todayKey, weekdayOf } from "@/lib/date";
import { useLicenseStatus, useLicenseStore } from "@/lib/license";
import { countCompletedSets } from "@/lib/macros";
import { rewardWorkout } from "@/lib/rewards";
import { hapticTap, isNative } from "@/lib/platform";
import { useAppStore } from "@/lib/store";
import type { TabId } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS: { id: TabId; label: string; icon: typeof House }[] = [
  { id: "home", label: "Heute", icon: House },
  { id: "plan", label: "Plan", icon: Dumbbell },
  { id: "food", label: "Essen", icon: Utensils },
  { id: "stats", label: "Profil", icon: UserRound },
];

export function AppShell({ tab }: { tab: TabId }) {
  const [date, setDate] = useState(todayKey);
  const accent = useAppStore((s) => s.profile.accent ?? "blue");
  const theme = useAppStore((s) => s.profile.theme ?? "dark");
  const onboarded = useAppStore((s) => s.onboarded);
  const setOnboarded = useAppStore((s) => s.setOnboarded);
  const initLicense = useLicenseStore((s) => s.init);
  const status = useLicenseStatus();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    void useOpenAiKey.getState().load();
  }, []);

  useEffect(() => {
    void initLicense();
    if (isNative()) {
      void import("@capacitor/splash-screen").then(({ SplashScreen }) => SplashScreen.hide());
      void import("@capacitor/app").then(({ App }) =>
        App.addListener("resume", () => {
          setDate(todayKey());
          void initLicense();
        }),
      );
    }
  }, [initLicense]);

  useEffect(() => {
    const tick = () => setDate(todayKey());
    const interval = window.setInterval(tick, 20000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    const until = window.setTimeout(tick, msUntilMidnight() + 400);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(until);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [date]);

  useEffect(() => {
    const preset = ACCENT_PRESETS[accent] ?? ACCENT_PRESETS.blue;
    const t = THEME_PRESETS[theme] ?? THEME_PRESETS.dark;
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.setProperty("--color-primary", preset.primary);
    root.style.setProperty("--color-primary-fg", preset.primaryFg);
    root.style.setProperty("--color-glow", preset.glow);
    root.style.setProperty("--color-bg", t.bg);
    root.style.setProperty("--color-surface", t.surface);
    root.style.setProperty("--color-surface-2", t.surface2);
    root.style.setProperty("--color-fg", t.fg);
    root.style.setProperty("--color-muted", t.muted);
    root.style.setProperty("--color-subtle", t.subtle);
    root.style.setProperty("--color-border", t.border);
    root.style.setProperty("--shadow-border", t.shadow);
    root.style.setProperty("--shadow-border-hover", t.shadowHover);
    if (isNative()) {
      void import("@capacitor/status-bar").then(({ StatusBar, Style }) =>
        StatusBar.setStyle({ style: theme === "light" ? Style.Light : Style.Dark }).catch(() => undefined),
      );
    }
  }, [accent, theme]);

  const weekday = weekdayOf(date);

  // Alle Sätze des heutigen Trainings abgehakt → automatisch abschließen + Belohnung
  const todayLog = useAppStore((s) => s.logs[date]);
  const todayPlan = useAppStore((s) => s.plan.find((d) => d.weekday === weekday));
  const setWorkoutDone = useAppStore((s) => s.setWorkoutDone);
  useEffect(() => {
    if (!todayPlan || todayPlan.rest || !todayPlan.exercises.length || !todayLog || todayLog.workoutDone) return;
    const all = todayPlan.exercises.every((e) => countCompletedSets(todayLog, e.id, e.sets) >= e.sets);
    if (all) {
      setWorkoutDone(date, true);
      rewardWorkout(date, todayPlan.name);
    }
  }, [todayLog, todayPlan, date, setWorkoutDone]);

  // Nach der Testphase: Profil (Export/Rechtliches) bleibt erreichbar, Rest hinter Paywall
  const locked = status.kind === "expired" && tab !== "stats";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[32rem] flex-col">
      <div className="sticky top-0 z-30 flex items-center justify-between bg-gradient-to-b from-bg via-bg/90 to-transparent px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="flex items-center gap-2">
          <span className="font-heading text-lg font-bold tracking-[0.2em]">NOX</span>
        </div>
        <div className="flex items-center gap-2">
          {status.kind === "trial" ? (
            <button
              type="button"
              onClick={() => setPaywallOpen(true)}
              className="tap rounded-full bg-surface-2/80 px-2.5 py-1 text-[11px] font-semibold text-muted shadow-[var(--shadow-border)]"
            >
              Test: {status.daysLeft} {status.daysLeft === 1 ? "Tag" : "Tage"}
            </button>
          ) : null}
          {status.kind === "lifetime" ? <Crown className="size-4 text-warn" aria-label="Lifetime" /> : null}
          <LevelChip onClick={() => void navigate({ to: "/", search: { tab: "stats" } })} />
        </div>
      </div>

      <main className="flex-1 px-4 pb-36">
        {locked ? (
          <div className="card mt-2 p-5">
            <PaywallContent />
          </div>
        ) : (
          <>
            {tab === "home" ? <Dashboard date={date} weekday={weekday} /> : null}
            {tab === "plan" ? <PlanView date={date} weekday={weekday} /> : null}
            {tab === "food" ? <FoodView date={date} /> : null}
            {tab === "stats" ? <StatsView date={date} onOpenPaywall={() => setPaywallOpen(true)} /> : null}
          </>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto grid w-full max-w-[30rem] grid-cols-4 rounded-2xl bg-surface/90 p-1.5 shadow-[var(--shadow-border),0_12px_40px_-12px_rgb(0_0_0/0.6)] backdrop-blur-xl">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <Link
                key={t.id}
                to="/"
                search={{ tab: t.id }}
                onClick={() => void hapticTap()}
                className={cn(
                  "tap flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors",
                  active ? "bg-primary text-primary-fg" : "text-subtle hover:text-fg",
                )}
              >
                <Icon className="size-5" strokeWidth={active ? 2.3 : 1.8} />
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <RewardOverlay />

      <Dialog open={paywallOpen} onOpenChange={setPaywallOpen}>
        <DialogContent title="NOX freischalten">
          <PaywallContent onClose={() => setPaywallOpen(false)} />
        </DialogContent>
      </Dialog>

      <Dialog open={!onboarded} onOpenChange={(o) => !o && setOnboarded(true)}>
        <DialogContent title="Willkommen bei NOX">
          <div className="flex flex-col gap-3 text-sm">
            <p>Dein Training, deine Ernährung, dein Fortschritt – alles in einer App.</p>
            <ul className="space-y-1.5 text-muted">
              <li>🍽️ Essen per Suche, Barcode oder Foto eintragen – mit exakter Grammzahl</li>
              <li>🧭 Trainingsplan in 30 Sekunden konfigurieren</li>
              <li>🔥 XP, Level, Streaks und Abzeichen für jeden Fortschritt</li>
            </ul>
            <div className="rounded-xl bg-surface-2 p-3 text-xs text-muted">
              Die ersten <strong className="text-fg">{APP_CONFIG.trial.days} Tage sind kostenlos</strong>. Danach
              einmalig {APP_CONFIG.pricing.lifetimeEur} € für die dauerhafte Freischaltung – kein Abo, keine automatische
              Abbuchung.
            </div>
            <Button
              size="lg"
              onClick={() => {
                setOnboarded(true);
                void navigate({ to: "/", search: { tab: "plan" } });
              }}
            >
              Los geht’s – Plan erstellen
            </Button>
            <button type="button" className="text-xs text-muted" onClick={() => setOnboarded(true)}>
              Später
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
