import type { ReactNode } from "react";

import { Breadcrumb, type Crumb } from "./breadcrumb";
import { PageBarIcon } from "./page-bar-icon";

export type PageHeaderProps = {
  title: ReactNode;
  /** A line or two under the bar that says what the screen is for. */
  description?: ReactNode;
  /** Buttons or status at the bar's right end, e.g. "Saved just now" and a primary action. */
  actions?: ReactNode;
  /** Before the title, e.g. a breadcrumb back to the list. Replaces the section's icon. */
  before?: ReactNode;
  /** Above the title, on a page below a top-level one (#514): its parents, then the page itself. */
  breadcrumb?: readonly Crumb[];
};

/**
 * The bar across the top of every signed-in screen: the
 * section's icon, the screen's title and its actions, staying in view while
 * the page scrolls. The description, if any, sits under it.
 */
export function PageHeader({ title, description, actions, before, breadcrumb }: PageHeaderProps) {
  return (
    <>
      <PageBar>
        <div className="flex min-w-0 flex-col gap-1">
          {breadcrumb && <Breadcrumb items={breadcrumb} />}
          <div className="flex min-w-0 items-center gap-2.5 lg:gap-3">
            {before ?? <PageBarIcon />}
            <h1 className="min-w-0 font-serif text-title text-pretty break-words">{title}</h1>
          </div>
        </div>
        {/* Wraps its own buttons when even a line of its own is too narrow (E33-1: Profile's four at 800 px);
            on a phone they keep to one row that scrolls sideways, so the sticky bar stays short. */}
        {actions && (
          <div className="flex max-w-full min-w-0 items-center gap-2 max-lg:overflow-x-auto max-lg:p-0.5 max-lg:[scrollbar-width:none] max-lg:[&>*]:shrink-0 lg:flex-wrap">
            {actions}
          </div>
        )}
      </PageBar>
      {/* The screen's content starts 32px under the bar (24px on a phone), after the description if there is one. */}
      {description ? (
        <p className="max-w-[640px] px-page pt-3 pb-6 text-lead text-pretty text-muted lg:pt-1 lg:pb-8">{description}</p>
      ) : (
        <div aria-hidden="true" className="h-5 lg:h-8" />
      )}
    </>
  );
}

/**
 * The bar itself, for screens that fill it some other way (a loading
 * skeleton, an error). Sticks to the top of the window; the shell's colour
 * behind it fills its rounded corners, so the page doesn't show through.
 */
export function PageBar({ children, compact = false }: { children: ReactNode; /** One row with a line under it, as on an application's page (E30-2). */ compact?: boolean }) {
  return (
    // On a desktop (lg): -mx-px over the panel's side borders, so the bar's
    // own line up with them, and pt-2 for the shell's 8px above the panel, as
    // at its sides and bottom; it stays while the bar sticks, so nothing
    // scrolls by above it. On a phone the bar is the top of the window: frosted,
    // clear of the notch, with a hairline once the page scrolls under it. The
    // frost is on a layer behind it, so a part docked at the bottom of the
    // window (an application's actions) stays fixed to the window.
    <div className="bar-raise sticky top-0 z-20 pt-[var(--safe-top)] before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-surface/85 before:backdrop-blur-xl before:backdrop-saturate-150 lg:-mx-px lg:bg-paper lg:pt-2 lg:before:hidden print:static">
      <div
        className={
          compact
            ? "flex min-h-12 flex-wrap items-center gap-x-6 gap-y-3 px-page py-3 max-lg:border-b max-lg:border-line lg:rounded-t-panel lg:border lg:border-line-card lg:border-b-line lg:bg-surface lg:px-7 lg:py-[18px]"
            : "flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-3 px-page pt-4 pb-3 lg:rounded-t-panel lg:border lg:border-b-0 lg:border-line-card lg:bg-surface lg:pt-7 lg:pb-4"
        }
      >
        {children}
      </div>
    </div>
  );
}
