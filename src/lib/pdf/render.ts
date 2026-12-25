import "server-only";

import { chromium, type Browser } from "playwright-core";

import { env } from "@/lib/env";

import { printWithDesktopApp } from "./desktop-print";
import { PRINT_TOKEN_HEADER, signPrintToken } from "./print-token";

// PDFs are printed by headless Chromium from the app's own print pages, so
// they match the preview (RES-5, RES-7). One browser is shared by every
// render and relaunched if it crashes; a few pages print at once and the
// rest wait their turn. After a while without renders the browser closes to
// give its memory back, and the next render starts it again. (Xperia fork) A
// render has a time limit as a whole; past it the browser is taken for hung
// and killed, so it can't hold a slot or the phone's memory.

/**
 * Pages printed at the same time; the rest queue. Measured with 2 vCPUs and
 * 1 GB (E11-6): a render takes about 0.25 s, so more at once only shares the
 * CPU; six requested together finish in 1.4 s at a peak of 520 MB.
 */
export const MAX_CONCURRENT_RENDERS = 2;
/** Close the browser after this long without a render. */
const IDLE_MS = 5 * 60_000;
const NAVIGATION_TIMEOUT_MS = 20_000;
/**
 * (Xperia fork) From having its slot to having the PDF; a render takes
 * seconds, also on a phone that starts the browser for it. One that lost its
 * browser to another that hung gets this once more, so none holds a slot for
 * over twice this.
 */
export const RENDER_TIMEOUT_MS = 60_000;
/** (Xperia fork) Renders that may wait for a slot; one more is refused at once rather than left waiting for minutes. */
export const MAX_QUEUED_RENDERS = 20;

/** A running browser, and its process's id when it told (Playwright only closes a browser it can talk to). */
type Running = { browser: Browser; pid: number | null };

type Pool = {
  browser: Promise<Running> | null;
  active: number;
  queue: (() => void)[];
  idleTimer: ReturnType<typeof setTimeout> | null;
};

// Kept on globalThis so the dev server's hot reloads don't leak browsers.
const globalForPdf = globalThis as unknown as { pdfPool?: Pool };
const pool: Pool = (globalForPdf.pdfPool ??= { browser: null, active: 0, queue: [], idleTimer: null });

/**
 * (Xperia fork) Extra flags for a system Chromium: DOSSIER_CHROMIUM_ARGS,
 * separated by spaces. Termux's Chromium has no sandbox it can use on
 * Android, so there it is "--no-sandbox"; it only opens Dossier's own print
 * pages, from localhost.
 */
function extraChromiumArgs(): string[] {
  return (process.env.DOSSIER_CHROMIUM_ARGS ?? "").split(/\s+/).filter(Boolean);
}

/** Where the app itself is listening, for Chromium to open print pages. */
function appOrigin(): string {
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/** The browser's own process id, asked over the DevTools protocol; null when it doesn't say, or not soon. */
async function processId(launched: Browser): Promise<number | null> {
  const ask = async () => {
    const session = await launched.newBrowserCDPSession();
    const { processInfo } = await session.send("SystemInfo.getProcessInfo");
    await session.detach();
    return processInfo.find((entry) => entry.type === "browser")?.id ?? null;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 5_000);
  });
  return Promise.race([ask().catch(() => null), late]).finally(() => clearTimeout(timer));
}

/** Browsers killed for hanging, whose other render deserves another try. */
const killed = new WeakSet<Promise<Running>>();

/**
 * Ends a browser that stopped answering, and leaves the next render to start
 * another. Its process is killed; without its id, close() asks it to leave
 * and Playwright kills it 30 seconds later.
 */
function killBrowser(hung: Promise<Running>): void {
  if (pool.browser === hung) pool.browser = null;
  killed.add(hung);
  void hung
    .then(({ browser: open, pid }) => {
      // Only while it's still there: the system may give a gone process's id to another.
      if (pid !== null && open.isConnected()) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          // Gone by itself.
        }
      }
      return open.close();
    })
    .catch(() => {});
}

function browser(): Promise<Running> {
  if (!pool.browser) {
    const launching = chromium
      .launch({
        // Docker gives /dev/shm only 64 MB.
        args: ["--disable-dev-shm-usage", ...extraChromiumArgs()],
        // (Xperia fork) Where Playwright's own Chromium has no build, as on
        // Android with Termux, the system's: DOSSIER_CHROMIUM_PATH.
        executablePath: process.env.DOSSIER_CHROMIUM_PATH || undefined,
      })
      .then(async (launched) => {
        // A crashed or closed browser is replaced on the next render.
        launched.on("disconnected", () => {
          if (pool.browser === launching) pool.browser = null;
        });
        return { browser: launched, pid: await processId(launched) };
      });
    launching.catch(() => {
      if (pool.browser === launching) pool.browser = null;
    });
    pool.browser = launching;
  }
  return pool.browser;
}

async function acquire(): Promise<void> {
  if (pool.idleTimer) clearTimeout(pool.idleTimer);
  pool.idleTimer = null;
  if (pool.active < MAX_CONCURRENT_RENDERS) {
    pool.active += 1;
    return;
  }
  if (pool.queue.length >= MAX_QUEUED_RENDERS) throw new Error("Too many PDFs are waiting to be printed. Try again in a minute.");
  // The slot is handed over by release(), so `active` stays the same.
  await new Promise<void>((resolve) => pool.queue.push(resolve));
}

function release(): void {
  const next = pool.queue.shift();
  if (next) return next();
  pool.active -= 1;
  if (pool.active === 0) {
    pool.idleTimer = setTimeout(() => {
      const closing = pool.browser;
      pool.browser = null;
      void closing?.then(({ browser: open }) => open.close()).catch(() => {});
    }, IDLE_MS);
    pool.idleTimer.unref?.();
  }
}

/** Prints the page in a context of its own in `running`. */
async function print({ browser: open }: Running, path: string): Promise<Uint8Array> {
  const origin = appOrigin();
  const context = await open.newContext({
    extraHTTPHeaders: { [PRINT_TOKEN_HEADER]: await signPrintToken(path) },
  });
  try {
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort("blockedbyclient"),
    );
    const page = await context.newPage();
    const response = await page.goto(`${origin}${path}`, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT_MS });
    if (!response?.ok()) throw new Error(`The print page ${path} answered ${response?.status() ?? "nothing"}.`);
    // A print page only redirects when it refuses the token, to the sign-in
    // page, which answers 200. Printing that would hand it over as the document.
    if (response.request().redirectedFrom()) throw new Error(`The print page ${path} redirected to ${new URL(page.url()).pathname}.`);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await context.close();
  }
}

class PrintTimeout extends Error {}

/** One try at a render, within the time limit: past it, its browser is killed. */
async function printInTime(running: Promise<Running>, path: string): Promise<Uint8Array> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new PrintTimeout(`Printing ${path} took over ${RENDER_TIMEOUT_MS / 1000} seconds, so it was stopped. Try again.`));
      killBrowser(running);
    }, RENDER_TIMEOUT_MS);
  });
  try {
    const printing = running.then((open) => print(open, path));
    // Once it's late, nobody waits for what the killed browser still says.
    printing.catch(() => {});
    return await Promise.race([printing, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Prints an app page (e.g. "/print/base") to a PDF at the page size its
 * print CSS sets. Chromium may only talk to the app: anything else is
 * blocked, so fonts come from the bundle and nothing leaves the server.
 */
export async function renderPdf(path: string): Promise<Uint8Array> {
  if (env.DOSSIER_DESKTOP_PRINT_URL) return printWithDesktopApp(env.DOSSIER_DESKTOP_PRINT_URL, path);
  await acquire();
  try {
    const running = browser();
    try {
      return await printInTime(running, path);
    } catch (error) {
      // The page beside it hung and took the browser along: this one prints in a new one.
      if (error instanceof PrintTimeout || !killed.has(running)) throw error;
      return await printInTime(browser(), path);
    }
  } finally {
    release();
  }
}
