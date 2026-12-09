import { z } from "zod";

// A message drafted on a click (E30-7, E30-8): an answer to the offer, or a
// follow-up, kept on the application until it's sent or let go. The Xperia
// fork adds a thank-you after an interview round, and a short message to one
// of the application's contacts: asking them for a referral, or a note to the
// hiring manager.

export const MESSAGE_KINDS = ["accept", "more", "decline", "follow-up", "thank-you", "referral", "hiring-manager"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/** The kinds written to one of the application's contacts, which say which (Xperia fork). */
export const CONTACT_KINDS: readonly MessageKind[] = ["referral", "hiring-manager"];
/** The kinds that answer in the application's own Gmail thread; the others are copied, or opened in the mail app. */
export const THREAD_KINDS: readonly MessageKind[] = ["accept", "more", "decline", "follow-up"];

/** Application.messageDraft */
export const messageDraftSchema = z.object({
  kind: z.enum(MESSAGE_KINDS),
  /** Who it's for: the posting's address, or empty when it doesn't give one. */
  to: z.string(),
  subject: z.string(),
  body: z.string(),
  writtenWith: z.string(),
  /** ISO. */
  at: z.string(),
  /** The contact it's to, for a referral ask or a note to the hiring manager (Xperia fork). */
  contactId: z.string().optional(),
  /** The interview round it thanks them for (Xperia fork). */
  interviewId: z.string().optional(),
});
export type MessageDraft = z.infer<typeof messageDraftSchema>;

/** What each kind is, for its card and its toasts. */
export const MESSAGE_TITLES: Record<MessageKind, string> = {
  accept: "Your acceptance",
  more: "Asking for more",
  decline: "Declining politely",
  "follow-up": "A follow-up",
  "thank-you": "A thank-you note",
  referral: "Asking for a referral",
  "hiring-manager": "A note to the hiring manager",
};
