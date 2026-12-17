import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F2): stubs, with their final signatures. */

// (Xperia fork) The hiring systems' public JSON: only where robots.txt
// allows it, one request a second to each, with limits on time and size.

export type PublicAnswer = { status: number; json: unknown } | { status: null; why: "robots" | "unreachable" | "too-big" | "not-json" };

export async function getPublicJson(url: string, options?: { signal?: AbortSignal }): Promise<PublicAnswer> {
  return { status: null, why: "unreachable" };
}
