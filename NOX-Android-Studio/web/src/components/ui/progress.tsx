import { cn } from "@/lib/utils";

export function ProgressBar({ value, className, shine }: { value: number; className?: string; shine?: boolean }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-2", className)}>
      <div
        className={cn("h-full rounded-full bg-primary transition-[width] duration-500 ease-out", shine && "xp-bar")}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
