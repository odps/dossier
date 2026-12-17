import "server-only";

import { robotsAllowed } from "@/lib/startups/robots";
import { STARTUPS_USER_AGENT, testAddress } from "@/lib/startups/http";

import { neverOpened } from "./automatic-access";
import { readLimited } from "./http";

// (Xperia fork) The hiring systems' public JSON: only where robots.txt
// allows it, one request a second to each, with limits on time and size.
// Nothing is kept, and redirects aren't followed. For addresses on the
// systems' own fixed hosts, never one a posting gives.

export type PublicAnswer = { status: number; json: unknown } | { status: null; why: "robots" | "unreachable" | "too-big" | "not-json" };

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 5 * 1024 * 1024;
/** Between two requests to one host: Lever's robots.txt asks for a second. */
const GAP_MS = 1000;

/** When each host may be asked next. */
const nextTurn = new Map<string, number>();

/** Waits for the host's turn; false when it was cancelled meanwhile. */
async function turn(host: string, signal?: AbortSignal): Promise<boolean> {
  if (nextTurn.size > 200) for (const [known, at] of nextTurn) if (at <= Date.now()) nextTurn.delete(known);
  const at = Math.max(Date.now(), nextTurn.get(host) ?? 0);
  nextTurn.set(host, at + GAP_MS);
  const wait = at - Date.now();
  if (wait > 0) await new Promise<void>((resolve) => setTimeout(resolve, wait));
  return !signal?.aborted;
}

/**
 * GETs an address's JSON. `status` is the answer's, with its JSON or null for
 * an error page; null when there was no answer to go by, and why.
 */
export async function getPublicJson(url: string, options: { signal?: AbortSignal } = {}): Promise<PublicAnswer> {
  const unreachable = { status: null, why: "unreachable" } as const;
  if (neverOpened(url) !== null || !(await robotsAllowed(url))) return { status: null, why: "robots" };
  if (!(await turn(new URL(url).host, options.signal))) return unreachable;
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch(testAddress(url), {
      headers: { "user-agent": STARTUPS_USER_AGENT, accept: "application/json" },
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      redirect: "manual",
      cache: "no-store",
    });
    // Moved somewhere else (Greenhouse's site does, for a posting that's gone): not an answer.
    if (response.status < 200 || (response.status >= 300 && response.status < 400)) {
      await response.body?.cancel();
      return unreachable;
    }
    const text = await readLimited(response, MAX_BYTES);
    if (text === null) return { status: null, why: "too-big" };
    try {
      return { status: response.status, json: JSON.parse(text) as unknown };
    } catch {
      return response.ok ? { status: null, why: "not-json" } : { status: response.status, json: null };
    }
  } catch {
    return unreachable;
  }
}
