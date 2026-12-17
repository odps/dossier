/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F6): stubs, with their final signatures. */

// (Xperia fork) Whether a form may be filled without another click: only one
// the user validated in the queue, on the site it was validated for, once.

/** `origin` is the message's own (event.origin, as ?from= was checked), never the address the page says it has. */
export function autoFillDecision(input: {
  enabled: boolean;
  linked: boolean;
  origin: string;
  page: { url: string };
  postingUrl: string;
  formUrl: string;
  atsRef: string;
  score: number;
  approvedAt: Date | null;
  filledAt: Date | null;
  sent: boolean;
  now: Date;
}): "auto" | "ask" {
  return "ask";
}
