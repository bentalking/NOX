import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("card p-4", className)}>{children}</section>;
}

export function CardHeader({
  icon,
  title,
  action,
  subtitle,
}: {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        {icon ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">{icon}</span>
        ) : null}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{title}</p>
          {subtitle ? <p className="truncate text-xs text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, right }: { eyebrow: ReactNode; title: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 pt-1">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">{eyebrow}</p>
        <h1 className="mt-1 truncate font-heading text-[1.85rem] leading-tight font-semibold tracking-tight">{title}</h1>
      </div>
      {right}
    </header>
  );
}
