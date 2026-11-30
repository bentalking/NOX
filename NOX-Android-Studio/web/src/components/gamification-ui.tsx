import { Flame, Trophy } from "lucide-react";
import { ProgressBar } from "@/components/ui/progress";
import { BADGES, type BadgeId, computeStreak, levelFromXp, levelTitle, useProgressStore } from "@/lib/gamification";
import type { Quest } from "@/lib/rewards";
import { cn } from "@/lib/utils";

export function useLevel() {
  const xp = useProgressStore((s) => s.xp);
  return { xp, ...levelFromXp(xp) };
}

export function useStreak() {
  const days = useProgressStore((s) => s.activeDays);
  return computeStreak(days);
}

export function LevelChip({ onClick }: { onClick?: () => void }) {
  const { level } = useLevel();
  const streak = useStreak();
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap flex items-center gap-1.5 rounded-full bg-surface-2/80 py-1 pr-2.5 pl-1 text-xs font-semibold shadow-[var(--shadow-border)]"
      aria-label={`Level ${level}, Streak ${streak} Tage`}
    >
      <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[11px] text-primary-fg">{level}</span>
      <Flame className={cn("size-3.5", streak > 0 ? "text-warn" : "text-subtle")} />
      <span className="tabular-nums">{streak}</span>
    </button>
  );
}

export function XpCard() {
  const { xp, level, into, needed, progress } = useLevel();
  const streak = useStreak();
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-primary font-heading text-lg font-bold text-primary-fg">
            {level}
          </div>
          <div>
            <p className="text-sm font-semibold">{levelTitle(level)}</p>
            <p className="text-xs text-muted tabular-nums">
              {into} / {needed} XP bis Level {level + 1}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="flex items-center justify-end gap-1 font-heading text-lg font-semibold tabular-nums">
            <Flame className={cn("size-4", streak > 0 ? "text-warn" : "text-subtle")} />
            {streak}
          </p>
          <p className="text-[11px] text-muted">Tage Streak</p>
        </div>
      </div>
      <ProgressBar value={progress} shine className="mt-3" />
      <p className="mt-1.5 text-[11px] text-subtle tabular-nums">{xp} XP gesamt</p>
    </div>
  );
}

export function QuestList({ quests }: { quests: Quest[] }) {
  const done = quests.filter((q) => q.done).length;
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Trophy className="size-4 text-primary" /> Tagesziele
        </p>
        <span className="text-xs text-muted tabular-nums">
          {done}/{quests.length} · +40 XP Bonus
        </span>
      </div>
      <ul className="mt-3 space-y-2.5">
        {quests.map((q) => (
          <li key={q.id}>
            <div className="flex items-center justify-between text-sm">
              <span className={cn(q.done && "text-muted line-through")}>{q.label}</span>
              <span className={cn("text-xs tabular-nums", q.done ? "text-ok" : "text-muted")}>
                {q.done ? "✓" : `${q.progress}/${q.target}`}
              </span>
            </div>
            <ProgressBar value={q.target ? q.progress / q.target : 0} className="mt-1 h-1.5" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BadgeGrid() {
  const unlocked = useProgressStore((s) => s.badges);
  const ids = Object.keys(BADGES) as BadgeId[];
  return (
    <div className="grid grid-cols-4 gap-2">
      {ids.map((id) => {
        const b = BADGES[id];
        const has = Boolean(unlocked[id]);
        return (
          <div
            key={id}
            title={`${b.title}: ${b.desc}`}
            className={cn(
              "flex flex-col items-center gap-1 rounded-xl bg-surface-2 px-1 py-2.5 text-center",
              !has && "opacity-35 grayscale",
            )}
          >
            <span className="text-2xl leading-none">{b.emoji}</span>
            <span className="line-clamp-2 text-[10px] leading-tight font-medium">{b.title}</span>
          </div>
        );
      })}
    </div>
  );
}
