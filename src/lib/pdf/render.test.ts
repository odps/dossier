import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A fake Chromium: each page waits until the test lets it print.
const fake = vi.hoisted(() => {
  type Handler = () => void;
  const state = {
    launches: 0,
    printing: 0,
    maxPrinting: 0,
    releases: [] as (() => void)[],
    routes: [] as string[],
    disconnect: undefined as Handler | undefined,
    redirected: false,
    // (Xperia fork) The step that never answers, for the pages opened while it's set.
    hangs: null as "fonts" | "pdf" | "close" | null,
    closed: 0,
  };
  const never = () => new Promise<never>(() => {});
  const launch = async () => {
    state.launches += 1;
    const pid = 1_000_000 + state.launches;
    let connected = true;
    const lost: (() => void)[] = [];
    state.disconnect = undefined;
    return {
      isConnected: () => connected,
      newBrowserCDPSession: async () => ({ send: async () => ({ processInfo: [{ type: "GPU", id: 1 }, { type: "browser", id: pid }] }), detach: async () => {} }),
      on: (event: string, handler: Handler) => {
        if (event === "disconnected") state.disconnect = handler;
      },
      close: async () => {
        state.closed += 1;
        connected = false;
        lost.forEach((fail) => fail());
      },
      newContext: async () => ({
        route: async (_pattern: string, handler: (route: unknown) => void) => {
          for (const url of ["http://localhost:3000/_next/static/app.css", "https://fonts.example/font.woff2"]) {
            handler({
              request: () => ({ url: () => url }),
              continue: () => state.routes.push(`continue ${url}`),
              abort: () => state.routes.push(`abort ${url}`),
            });
          }
        },
        newPage: async (hangs = state.hangs) => ({
          goto: async () => ({ ok: () => true, status: () => 200, request: () => ({ redirectedFrom: () => (state.redirected ? {} : null) }) }),
          url: () => "http://localhost:3000/login?next=%2Fprint%2Fbase",
          evaluate: async () => (hangs === "fonts" ? never() : undefined),
          pdf: async () => {
            state.printing += 1;
            state.maxPrinting = Math.max(state.maxPrinting, state.printing);
            // A page is lost with its browser.
            await new Promise<void>((resolve, reject) => {
              if (hangs !== "pdf") state.releases.push(resolve);
              lost.push(() => reject(new Error("Target closed")));
            }).finally(() => (state.printing -= 1));
            return new Uint8Array([37, 80, 68, 70]);
          },
        }),
        close: async () => (state.hangs === "close" ? never() : undefined),
      }),
    };
  };
  return { state, launch };
});

vi.mock("playwright-core", () => ({ chromium: { launch: fake.launch } }));
// Signing takes a turn of the real clock, which the fake one below can't wait for.
vi.mock("./print-token", () => ({ PRINT_TOKEN_HEADER: "x-print-token", signPrintToken: async () => "token" }));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));

const { MAX_CONCURRENT_RENDERS, MAX_QUEUED_RENDERS, RENDER_TIMEOUT_MS, renderPdf } = await import("./render");

/** Lets the pages that are printing finish, one tick at a time. */
async function settle() {
  for (let i = 0; i < 20; i++) {
    fake.state.releases.splice(0).forEach((release) => release());
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

beforeEach(() => {
  fake.state.routes = [];
  fake.state.maxPrinting = 0;
});

describe("renderPdf", () => {
  it("prints a page to PDF, letting Chromium reach only the app", async () => {
    const rendering = renderPdf("/print/base");
    await settle();
    expect(await rendering).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(fake.state.routes).toEqual([
      "continue http://localhost:3000/_next/static/app.css",
      "abort https://fonts.example/font.woff2",
    ]);
  });

  it("refuses to print a page that redirected, rather than print the sign-in page as the document (#328)", async () => {
    fake.state.redirected = true;
    try {
      await expect(renderPdf("/print/base?fit=1")).rejects.toThrow("The print page /print/base?fit=1 redirected to /login.");
    } finally {
      fake.state.redirected = false;
    }
  });

  it("reuses one browser and prints at most two pages at once, queueing the rest", async () => {
    const launches = fake.state.launches;
    const renders = Array.from({ length: 5 }, () => renderPdf("/print/base"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fake.state.printing).toBe(MAX_CONCURRENT_RENDERS);
    await settle();
    await Promise.all(renders);
    expect(fake.state.maxPrinting).toBe(MAX_CONCURRENT_RENDERS);
    expect(fake.state.launches).toBe(launches);
  });

  it("starts a new browser after the old one crashed", async () => {
    const launches = fake.state.launches;
    fake.state.disconnect?.();
    const rendering = renderPdf("/print/base");
    await settle();
    await rendering;
    expect(fake.state.launches).toBe(launches + 1);
  });
});

describe("a Chromium that hangs (Xperia fork)", () => {
  const kill = vi.spyOn(process, "kill");
  beforeEach(() => {
    vi.useFakeTimers();
    kill.mockReset().mockReturnValue(true);
  });
  afterEach(() => {
    fake.state.hangs = null;
    vi.useRealTimers();
  });
  /** Lets what's ready go on, without time passing. */
  const tick = async () => {
    for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(0);
  };

  it.each(["fonts", "pdf", "close"] as const)("stops a render stuck at %s after its time, kills the browser and frees its slot", async (step) => {
    fake.state.disconnect?.();
    fake.state.hangs = step;
    const launches = fake.state.launches;
    const stuck = expect(renderPdf("/print/stuck")).rejects.toThrow("took over 60 seconds");
    await tick();
    fake.state.releases.splice(0).forEach((release) => release());
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS - 1);
    expect(kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await stuck;
    expect(kill).toHaveBeenCalledWith(1_000_000 + launches + 1, "SIGKILL");

    // The next one prints, in a new browser.
    fake.state.hangs = null;
    const next = renderPdf("/print/base");
    await tick();
    fake.state.releases.splice(0).forEach((release) => release());
    expect(await next).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(fake.state.launches).toBe(launches + 2);
  });

  it("gives up on two that hang together, one after its second try, and frees both slots", async () => {
    fake.state.disconnect?.();
    fake.state.hangs = "pdf";
    const stuck = [renderPdf("/print/a"), renderPdf("/print/b")].map((render) => expect(render).rejects.toThrow("took over 60 seconds"));
    await vi.advanceTimersByTimeAsync(2 * RENDER_TIMEOUT_MS);
    await Promise.all(stuck);
    expect(kill).toHaveBeenCalledTimes(2);

    fake.state.hangs = null;
    const next = Array.from({ length: MAX_CONCURRENT_RENDERS }, () => renderPdf("/print/base"));
    await tick();
    expect(fake.state.printing).toBe(MAX_CONCURRENT_RENDERS);
    fake.state.releases.splice(0).forEach((release) => release());
    await Promise.all(next);
  });

  it("prints again, in a new browser, the page that lost its browser to the one that hung", async () => {
    fake.state.disconnect?.();
    fake.state.hangs = "pdf";
    const stuck = expect(renderPdf("/print/stuck")).rejects.toThrow("took over 60 seconds");
    await tick();
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS / 2);
    fake.state.hangs = null;
    const beside = renderPdf("/print/beside");
    await tick();
    // Still printing when its browser goes.
    fake.state.releases = [];
    await vi.advanceTimersByTimeAsync(RENDER_TIMEOUT_MS / 2);
    await stuck;
    await tick();
    fake.state.releases.splice(0).forEach((release) => release());
    expect(await beside).toEqual(new Uint8Array([37, 80, 68, 70]));
  });

  it("refuses a render when too many are waiting already", async () => {
    const renders = Array.from({ length: MAX_CONCURRENT_RENDERS + MAX_QUEUED_RENDERS }, () => renderPdf("/print/base"));
    await tick();
    await expect(renderPdf("/print/base")).rejects.toThrow("Too many PDFs are waiting");
    for (let i = 0; i < renders.length; i++) {
      fake.state.releases.splice(0).forEach((release) => release());
      await tick();
    }
    expect(await Promise.all(renders)).toHaveLength(MAX_CONCURRENT_RENDERS + MAX_QUEUED_RENDERS);
  });
});
