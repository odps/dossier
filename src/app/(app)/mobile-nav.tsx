"use client";

import { BriefcaseBusiness, House, LayoutGrid, LogOut, Plus, Search, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { useRef, useState } from "react";

import { signOut } from "@/lib/auth/actions";
import { cn } from "@/lib/cn";
import { isCurrent, NAV, type NavItem } from "@/lib/nav";
import type { ColorScheme } from "@/lib/ui-preferences";

import { openJumpTo } from "./jump/jump-to";
import { ThemeToggle } from "./theme-toggle";

/** The tab bar's own sections; everything else is under More. */
const TABS: NavItem[] = [
  { href: "/", label: "Home", icon: House, isActive: (pathname) => pathname === "/" },
  {
    href: "/applications",
    label: "Applications",
    icon: BriefcaseBusiness,
    isActive: (pathname) => pathname === "/applications" || pathname.startsWith("/applications/"),
  },
];
const AFTER_NEW: NavItem[] = [{ href: "/jobs", label: "Positions", icon: Search }];
const IN_BAR = new Set([...TABS, ...AFTER_NEW].map((item) => item.href));
/** Every other section, in the sidebar's order. */
const MORE: NavItem[] = NAV.flatMap((group) => group.items).filter((item) => !IN_BAR.has(item.href));

/** Up to two initials for the avatar, e.g. "Jane Doe" → "JD". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";
}

/**
 * The phone's and tablet's navigation, below 1024px where the sidebar would
 * crowd the screen: a tab bar along the bottom, in reach of a thumb, with
 * the main sections, New application in the middle and More, a sheet with
 * the rest (Jump to, every other section, the theme and signing out). It
 * keeps clear of the home indicator (safe-area insets) when installed.
 */
export function MobileNav({
  userName,
  version,
  desktop,
  colorScheme,
  counts = {},
}: {
  userName: string;
  version: string;
  desktop: boolean;
  colorScheme?: ColorScheme;
  /** Badges by section, as in the sidebar. */
  counts?: Record<string, number>;
}) {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const jumping = useRef(false);
  const moreCount = MORE.reduce((sum, item) => sum + (counts[item.href] ?? 0), 0);
  const moreCurrent = MORE.some((item) => isCurrent(item, pathname));
  const creating = pathname === "/new" || pathname.startsWith("/new/");

  return (
    <>
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/90 pb-[var(--safe-bottom)] shadow-bar backdrop-blur-xl backdrop-saturate-150 lg:hidden print:hidden"
      >
        <ul className="mx-auto grid h-[var(--tabbar-height)] max-w-[640px] grid-cols-5 items-stretch px-1">
          {TABS.map((item) => (
            <li key={item.href} className="flex">
              <Tab item={item} current={isCurrent(item, pathname)} />
            </li>
          ))}
          <li className="flex items-center justify-center">
            {/* The screen's one big action, everywhere (E27-7): always a fresh start. */}
            <Link
              href="/new?fresh=1"
              aria-current={creating ? "page" : undefined}
              className="pressable grid size-12 place-items-center rounded-[16px] bg-accent text-on-accent shadow-accent hover:bg-accent-hover hover:text-on-accent"
            >
              <Plus size={24} strokeWidth={2.25} aria-hidden="true" />
              <span className="sr-only">New application</span>
            </Link>
          </li>
          {AFTER_NEW.map((item) => (
            <li key={item.href} className="flex">
              <Tab item={item} current={isCurrent(item, pathname)} />
            </li>
          ))}
          <li className="flex">
            <Dialog.Root open={open} onOpenChange={setOpen}>
              <Dialog.Trigger asChild>
                <button type="button" className={tabClassName(moreCurrent || open)} aria-current={moreCurrent ? "page" : undefined}>
                  <TabIcon icon={LayoutGrid} current={moreCurrent || open} count={moreCount} />
                  <span>More</span>
                  {moreCount > 0 && <span className="sr-only">, {moreCount} waiting</span>}
                </button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] motion-safe:animate-fade-in" />
                <Dialog.Content
                  aria-describedby={undefined}
                  // Jump to opens once the sheet has closed, so the sheet's focus return doesn't take its field's focus.
                  onCloseAutoFocus={(event) => {
                    if (!jumping.current) return;
                    jumping.current = false;
                    event.preventDefault();
                    openJumpTo();
                  }}
                  className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[calc(100dvh-var(--safe-top)-24px)] w-full max-w-[640px] flex-col overflow-y-auto rounded-t-sheet border border-b-0 border-line-popover bg-surface px-4 pt-3 pb-[calc(var(--safe-bottom)+16px)] shadow-menu focus:outline-none motion-safe:animate-sheet-up"
                >
                  <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-line-strong" />
                  <Dialog.Title className="sr-only">More</Dialog.Title>
                  <div className="flex items-center gap-3 px-1 pb-4">
                    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-serif text-[17px] text-on-primary">
                      {initials(userName)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-field font-medium">{userName}</span>
                      <span className="truncate text-meta text-muted">
                        {desktop ? "On this computer" : "Self-hosted"} · v{version}
                      </span>
                    </span>
                    <Dialog.Close className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-hover hover:text-ink">
                      <X size={20} aria-hidden="true" />
                      <span className="sr-only">Close</span>
                    </Dialog.Close>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      jumping.current = true;
                      setOpen(false);
                    }}
                    className="pressable mb-4 flex min-h-12 items-center gap-3 rounded-control border border-line-card bg-card px-4 text-field text-muted shadow-control hover:text-ink"
                  >
                    <Search size={18} aria-hidden="true" />
                    Jump to an application, position or setting…
                  </button>

                  <ul className="stagger grid grid-cols-3 gap-2">
                    {MORE.map((item) => {
                      const current = isCurrent(item, pathname);
                      const count = counts[item.href] ?? 0;
                      const Icon = item.icon;
                      return (
                        <li key={item.href} className="flex">
                          <Link
                            href={item.href}
                            onClick={() => setOpen(false)}
                            aria-current={current ? "page" : undefined}
                            className={cn(
                              "pressable relative flex min-h-[84px] flex-1 flex-col items-start justify-between gap-2 rounded-card border p-3 text-control font-medium no-underline",
                              current
                                ? "border-accent-line bg-accent-soft text-ink hover:text-ink"
                                : "border-line-card bg-card text-ink shadow-control hover:bg-hover hover:text-ink",
                            )}
                          >
                            <Icon size={20} aria-hidden="true" className={current ? "text-accent-text" : "text-muted"} />
                            <span className="leading-tight">{item.label}</span>{" "}
                            {count > 0 && (
                              <span className="absolute top-2.5 right-2.5 min-w-5 rounded-full bg-accent px-1.5 text-center text-[11px] leading-5 font-semibold text-on-accent">
                                {count}
                                <span className="sr-only"> waiting</span>
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-4 flex items-center gap-2 border-t border-line pt-3">
                    <div className="flex-1 [&>button]:min-h-11">
                      <ThemeToggle serverScheme={colorScheme} />
                    </div>
                    {!desktop && (
                      <form action={signOut}>
                        <button
                          type="submit"
                          className="flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-medium text-muted hover:bg-hover hover:text-ink"
                        >
                          <LogOut size={16} aria-hidden="true" />
                          Sign out
                        </button>
                      </form>
                    )}
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </li>
        </ul>
      </nav>
    </>
  );
}

const tabClassName = (current: boolean) =>
  cn(
    "pressable flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-control text-[11px] leading-none font-medium no-underline",
    current ? "text-ink hover:text-ink" : "text-muted hover:text-ink",
  );

function Tab({ item, current }: { item: NavItem; current: boolean }) {
  return (
    <Link href={item.href} aria-current={current ? "page" : undefined} className={tabClassName(current)}>
      <TabIcon icon={item.icon} current={current} />
      <span>{item.label}</span>
    </Link>
  );
}

/** A tab's icon in a pill that fills in the accent's tint when it's the current section. */
function TabIcon({ icon: Icon, current, count = 0 }: { icon: LucideIcon; current: boolean; count?: number }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid h-7 w-12 place-items-center rounded-full motion-safe:transition-colors motion-safe:duration-200",
        current ? "bg-accent-soft text-accent-text" : "",
      )}
    >
      <Icon size={20} strokeWidth={current ? 2.25 : 1.75} />
      {count > 0 && <span className="absolute top-0 right-2.5 size-2 rounded-full bg-accent ring-2 ring-card" />}
    </span>
  );
}
