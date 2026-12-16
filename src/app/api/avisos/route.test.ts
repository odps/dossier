import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const notices = vi.hoisted(() => ({ collect: vi.fn(async () => [{ tipo: "draft.ready", texto: "A draft is ready" }]) }));
vi.mock("@/lib/notifications/notify", () => ({ collectHomeserverNotices: notices.collect }));

import { GET } from "./route";

const KEY = "k".repeat(43);
const ask = (headers: Record<string, string>) => GET(new Request("http://127.0.0.1:8116/api/avisos", { headers }));

describe("(Xperia fork) GET /api/avisos", () => {
  beforeEach(() => {
    vi.stubEnv("DOSSIER_TRUST_PROXY_AUTH", "1");
    vi.stubEnv("DOSSIER_PROXY_SECRET", KEY);
    notices.collect.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("hands the gateway its notices, never cached", async () => {
    const response = await ask({ "x-auth-user": "oscar", "x-hs-proxy-key": KEY });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual([{ tipo: "draft.ready", texto: "A draft is ready" }]);
  });

  it("refuses anyone else, and a request the gateway passed on from outside", async () => {
    const refused: Record<string, string>[] = [{}, { "x-auth-user": "oscar" }, { "x-auth-user": "oscar", "x-hs-proxy-key": "wrong" }, { "x-auth-user": "oscar", "x-hs-proxy-key": KEY, "x-forwarded-for": "100.64.0.2" }];
    for (const headers of refused) {
      expect((await ask(headers)).status).toBe(401);
    }
    expect(notices.collect).not.toHaveBeenCalled();
  });

  it("trusts nobody without the shared key", async () => {
    vi.stubEnv("DOSSIER_PROXY_SECRET", "");
    expect((await ask({ "x-auth-user": "oscar", "x-hs-proxy-key": "" })).status).toBe(401);
  });
});
