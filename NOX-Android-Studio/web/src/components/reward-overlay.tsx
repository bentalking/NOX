import confetti from "canvas-confetti";
import { useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BADGES, levelTitle, useProgressStore } from "@/lib/gamification";
import { hapticSuccess } from "@/lib/platform";

/** Zeigt verdiente Belohnungen: kleine als Toast, große als Overlay mit Konfetti. */
export function RewardOverlay() {
  const reward = useProgressStore((s) => s.queue[0]);
  const dismiss = useProgressStore((s) => s.dismissReward);

  useEffect(() => {
    if (!reward) return;
    if (!reward.big) {
      toast.success(`${reward.title} · +${reward.xp} XP`);
      dismiss();
      return;
    }
    void hapticSuccess();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) {
      const color = getComputedStyle(document.documentElement).getPropertyValue("--color-primary").trim() || "#ffffff";
      confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 }, colors: [color, "#ffffff", "#e8b84a"], disableForReducedMotion: true });
      if (reward.levelUp) {
        setTimeout(() => confetti({ particleCount: 80, angle: 60, spread: 60, origin: { x: 0 } }), 250);
        setTimeout(() => confetti({ particleCount: 80, angle: 120, spread: 60, origin: { x: 1 } }), 400);
      }
    }
  }, [reward, dismiss]);

  if (!reward || !reward.big) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-6 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="card animate-pop w-full max-w-sm p-6 text-center">
        {reward.levelUp ? (
          <>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-primary uppercase">Level up</p>
            <p className="mt-2 font-heading text-6xl font-bold">{reward.levelUp}</p>
            <p className="mt-1 text-sm text-muted">Neuer Rang: {levelTitle(reward.levelUp)}</p>
          </>
        ) : (
          <p className="text-5xl">{reward.badges[0] ? BADGES[reward.badges[0]].emoji : "🏆"}</p>
        )}
        <h2 className="mt-4 font-heading text-xl font-semibold">{reward.title}</h2>
        {reward.subtitle ? <p className="mt-1 text-sm text-muted">{reward.subtitle}</p> : null}
        {reward.xp > 0 ? <p className="mt-3 font-heading text-2xl font-bold text-primary">+{reward.xp} XP</p> : null}
        {reward.badges.length ? (
          <div className="mt-4 space-y-2">
            {reward.badges.map((b) => (
              <div key={b} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-left">
                <span className="text-2xl">{BADGES[b].emoji}</span>
                <div>
                  <p className="text-sm font-semibold">Abzeichen: {BADGES[b].title}</p>
                  <p className="text-xs text-muted">{BADGES[b].desc}</p>
                </div>
              </div>
            ))}
          </div>
        ) : null}
        <Button className="mt-5 w-full" size="lg" onClick={dismiss}>
          Weiter
        </Button>
      </div>
    </div>
  );
}
