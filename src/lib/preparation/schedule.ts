import "server-only";

import { logServerError } from "@/lib/log";

import { resumeWaitingPreparations } from "./job";
import { purgePreparations } from "./store";

// (Xperia fork) The preparations' upkeep, a timer in this process like the
// archive's: every hour the ones this month's AI budget held back start again
// while there's room, and once a day what's encrypted of applications sent or
// closed 90 days ago is deleted.

const EVERY_MS = 60 * 60 * 1000;
const DAY_MS = 24 * EVERY_MS;

const globalForPreparations = globalThis as unknown as { preparationTimer?: ReturnType<typeof setInterval>; preparationsPurgedAt?: number };

/** The purge when a day has gone by since the last one, then the waiting ones; a purge that fails is tried again at the next. */
export async function preparationUpkeep(now: Date = new Date()): Promise<void> {
  if (now.getTime() - (globalForPreparations.preparationsPurgedAt ?? 0) >= DAY_MS) {
    try {
      await purgePreparations(now);
      globalForPreparations.preparationsPurgedAt = now.getTime();
    } catch (error) {
      logServerError("preparations", error);
    }
  }
  await resumeWaitingPreparations();
}

/** Now and every hour, once per process (dev reloads keep the timer they have). */
export function startPreparationSchedule(): void {
  if (globalForPreparations.preparationTimer) return;
  const check = () => void preparationUpkeep().catch((error: unknown) => logServerError("preparations", error));
  globalForPreparations.preparationTimer = setInterval(check, EVERY_MS);
  // Don't keep the process alive just for this.
  globalForPreparations.preparationTimer.unref?.();
  check();
}
