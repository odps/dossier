import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

/**
 * What a screen or list shows before it has anything (docs/design-system.md):
 * an icon in a soft tile, what will be here, how it gets filled, and the one
 * action that starts it, if there is one.
 */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon: LucideIcon;
  title: ReactNode;
  /** A sentence or two of guidance. */
  children?: ReactNode;
  /** The one thing to do, e.g. a link styled as a button. */
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 rounded-panel border border-dashed border-line-strong px-5 py-7 sm:px-7 sm:py-8 motion-safe:animate-rise-in",
        className,
      )}
    >
      <span aria-hidden="true" className="grid size-11 place-items-center rounded-[12px] bg-accent-soft text-accent-text">
        <Icon size={20} strokeWidth={1.75} />
      </span>
      <div className="flex max-w-[52ch] flex-col gap-1">
        <p className="font-serif text-[20px] leading-tight">{title}</p>
        {children && <div className="text-sm text-pretty text-muted">{children}</div>}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
