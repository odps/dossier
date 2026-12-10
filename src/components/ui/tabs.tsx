"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import { createContext, use } from "react";

import { cn } from "@/lib/cn";

/**
 * Tabs following the WAI-ARIA pattern: Tab moves into and out of the tab
 * list, the arrow keys move between tabs, and a tab's panel shows when it's
 * focused. Built on Radix Tabs; use `value`/`onValueChange` to control it.
 */
export const Tabs = TabsPrimitive.Root;

type TabsVariant = "underline" | "segmented" | "pills";

const VariantContext = createContext<TabsVariant>("underline");

export type TabsListProps = TabsPrimitive.TabsListProps & {
  /** `underline` for page tabs, `segmented` for tabs inside a panel, `pills` for tabs in a one-row header (E30-2). */
  variant?: TabsVariant;
};

export function TabsList({ variant = "underline", className, ...props }: TabsListProps) {
  return (
    <VariantContext value={variant}>
      <TabsPrimitive.List
        className={cn(
          "flex",
          variant === "underline"
            ? // One row that scrolls sideways on a phone, instead of wrapping into a second.
              "scrollbar-none gap-x-7 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-line)] max-sm:gap-x-5 sm:flex-wrap"
            : variant === "pills"
              ? "scrollbar-none max-w-full overflow-x-auto rounded-[11px] bg-track p-[3px] sm:flex-wrap"
              : "rounded-[11px] bg-track p-[3px]",
          className,
        )}
        {...props}
      />
    </VariantContext>
  );
}

const triggerClassNames: Record<TabsVariant, string> = {
  underline:
    "shrink-0 border-b-2 border-transparent pt-2.5 pb-[13px] text-sm whitespace-nowrap text-muted hover:text-ink motion-safe:transition-colors data-[state=active]:border-accent data-[state=active]:font-medium data-[state=active]:text-ink pointer-coarse:min-h-11",
  segmented:
    "flex-1 rounded-control p-2 text-control font-medium motion-safe:transition-[background-color,box-shadow] data-[state=active]:bg-card data-[state=active]:shadow-raised pointer-coarse:min-h-10",
  pills:
    "flex shrink-0 items-center gap-1.5 rounded-[8px] px-[13px] py-1.5 text-[13.5px] whitespace-nowrap text-document hover:text-ink motion-safe:transition-[background-color,box-shadow,color] data-[state=active]:bg-card data-[state=active]:font-medium data-[state=active]:text-ink data-[state=active]:shadow-raised pointer-coarse:min-h-10",
};

export function TabsTrigger({ className, ...props }: TabsPrimitive.TabsTriggerProps) {
  const variant = use(VariantContext);
  return (
    <TabsPrimitive.Trigger
      className={cn(
        triggerClassNames[variant],
        "disabled:cursor-not-allowed disabled:text-faint",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: TabsPrimitive.TabsContentProps) {
  return <TabsPrimitive.Content className={cn("outline-offset-4", className)} {...props} />;
}
