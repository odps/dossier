/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F3): stubs, with their final signatures. */

// (Xperia fork) The facts that limit what may be claimed: "never say I know
// Kubernetes" backs nothing, and "Docker, only in a proof of concept" backs
// Docker with that nuance. Found in code, in English and Spanish.

/** `never`: not to be claimed. `qualified`: only with what `sentence` says of it. `terms`: what it's about. */
export type FactLimit = { kind: "never" | "qualified"; sentence: string; terms: string[] };

/** The facts without the sentences that limit them, and those limits. */
export function splitFacts(texts: readonly string[], skillNames: readonly string[]): { facts: string[]; limits: FactLimit[] } {
  return { facts: [...texts], limits: [] };
}
