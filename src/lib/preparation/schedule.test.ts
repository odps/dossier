import { describe, expect, it, vi } from "vitest";

import { resumeWaitingPreparations } from "./job";
import { preparationUpkeep } from "./schedule";
import { purgePreparations } from "./store";

// (Xperia fork) The preparations' upkeep: the purge once a day, the waiting ones every time.

vi.mock("./job", () => ({ resumeWaitingPreparations: vi.fn(async () => 0) }));
vi.mock("./store", () => ({ purgePreparations: vi.fn(async () => 0) }));

describe("preparationUpkeep", () => {
  it("purges once a day and starts the waiting ones every time", async () => {
    const start = new Date("2026-12-18T10:00:00Z");
    const hours = (count: number) => new Date(start.getTime() + count * 60 * 60 * 1000);
    await preparationUpkeep(start);
    await preparationUpkeep(hours(1));
    await preparationUpkeep(hours(23));
    expect(purgePreparations).toHaveBeenCalledExactlyOnceWith(start);
    await preparationUpkeep(hours(24));
    expect(purgePreparations).toHaveBeenLastCalledWith(hours(24));
    expect(purgePreparations).toHaveBeenCalledTimes(2);
    expect(resumeWaitingPreparations).toHaveBeenCalledTimes(4);
  });

  it("still starts the waiting ones when the purge fails, and tries the purge again next time", async () => {
    vi.mocked(purgePreparations).mockClear();
    vi.mocked(resumeWaitingPreparations).mockClear();
    vi.mocked(purgePreparations).mockRejectedValueOnce(new Error("database down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const later = new Date("2026-12-25T10:00:00Z");
    await preparationUpkeep(later);
    expect(resumeWaitingPreparations).toHaveBeenCalledTimes(1);
    await preparationUpkeep(new Date(later.getTime() + 60 * 60 * 1000));
    expect(purgePreparations).toHaveBeenCalledTimes(2);
  });
});
