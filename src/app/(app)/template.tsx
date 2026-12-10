import type { ReactNode } from "react";

/**
 * Mounts afresh on every navigation, so each screen arrives with a short
 * rise and fade (animate-page-in). The transform lasts only while it
 * plays (320ms), so fixed parts inside aren't held by it afterwards;
 * reduced motion skips it.
 */
export default function AppTemplate({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-1 flex-col motion-safe:animate-page-in">{children}</div>;
}
