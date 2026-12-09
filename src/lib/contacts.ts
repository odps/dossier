import { z } from "zod";

import { ApplicationChannel, ContactRelationship, RejectionReason } from "@/generated/prisma/enums";

// Xperia fork: contacts and referrals, where an application came from and
// why it was rejected. A contact is a third party's personal data: only what
// following up needs is kept, their notes never go to the AI, and a message
// drafted to them gets only their name, title, company and relationship.

/** Who a contact is to the user, as the screens call it. */
export const RELATIONSHIPS: readonly { value: ContactRelationship; label: string }[] = [
  { value: ContactRelationship.RECRUITER, label: "Recruiter" },
  { value: ContactRelationship.HIRING_MANAGER, label: "Hiring manager" },
  { value: ContactRelationship.EMPLOYEE, label: "Works there" },
  { value: ContactRelationship.REFERRER, label: "Referrer" },
  { value: ContactRelationship.FORMER_COLLEAGUE, label: "Former colleague" },
  { value: ContactRelationship.OTHER, label: "Other" },
];

export const relationshipLabel = (value: ContactRelationship) => RELATIONSHIPS.find((entry) => entry.value === value)?.label ?? value;

/** Where an application came from, as the screens and the funnel's breakdown call it. */
export const CHANNELS: readonly { value: ApplicationChannel; label: string }[] = [
  { value: ApplicationChannel.PORTAL, label: "Job portal" },
  { value: ApplicationChannel.COMPANY_SITE, label: "Company site" },
  { value: ApplicationChannel.REFERRAL, label: "Referral" },
  { value: ApplicationChannel.RECRUITER, label: "Recruiter reached out" },
  { value: ApplicationChannel.NETWORK, label: "My network" },
  { value: ApplicationChannel.AGENT, label: "Job agent" },
  { value: ApplicationChannel.OTHER, label: "Other" },
];

export const channelLabel = (value: ApplicationChannel) => CHANNELS.find((entry) => entry.value === value)?.label ?? value;

/**
 * Where an application came from: what the user said, else what Dossier
 * knows (the job agent made it, it came from a portal's posting); null when
 * neither says.
 */
export function channelOf(application: { channel: ApplicationChannel | null; origin: "MANUAL" | "AGENT"; fromPosting: boolean }): ApplicationChannel | null {
  if (application.channel) return application.channel;
  if (application.origin === "AGENT") return ApplicationChannel.AGENT;
  return application.fromPosting ? ApplicationChannel.PORTAL : null;
}

/** Why an application was rejected, as the screens call it. */
export const REJECTION_REASONS: readonly { value: RejectionReason; label: string }[] = [
  { value: RejectionReason.POSITION_FILLED, label: "Position filled" },
  { value: RejectionReason.NOT_ENOUGH_EXPERIENCE, label: "Not enough experience" },
  { value: RejectionReason.SALARY, label: "Salary" },
  { value: RejectionReason.LOCATION, label: "Location" },
  { value: RejectionReason.NO_REASON_GIVEN, label: "No reason given" },
  { value: RejectionReason.OTHER, label: "Other" },
];

export const rejectionLabel = (value: RejectionReason) => REJECTION_REASONS.find((entry) => entry.value === value)?.label ?? value;

/** A LinkedIn link as typed: https:// added when there's no scheme; only LinkedIn's own addresses. */
export const linkedinUrlSchema = z
  .string()
  .trim()
  .max(300)
  .transform((value) => (value && !/^https?:\/\//i.test(value) ? `https://${value}` : value))
  .refine((value) => value === "" || /^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\//i.test(value), "That isn't a LinkedIn address, e.g. linkedin.com/in/name.");

/** A contact's fields as a form sends them. */
export const contactFieldsSchema = z.object({
  name: z.string().trim().min(1, "Give them a name.").max(200),
  title: z.string().trim().max(200),
  company: z.string().trim().max(200),
  linkedinUrl: linkedinUrlSchema,
  email: z.union([z.literal(""), z.email("That doesn't look like an email address.").max(320)]),
  notes: z.string().trim().max(5000),
  relationship: z.enum(ContactRelationship),
});
export type ContactFields = z.infer<typeof contactFieldsSchema>;

/** A contact as the screens have it. */
export type ContactView = ContactFields & {
  id: string;
  /** ISO, or null when never. */
  lastContactedAt: string | null;
  /** How many applications they're in. */
  applications: number;
};

/** A contact linked to an application, with their part in it. */
export type LinkedContact = ContactView & { role: ContactRelationship | null };

/** "Design Lead at Acme", "Acme", or "". */
export const contactLine = (contact: Pick<ContactFields, "title" | "company">) =>
  [contact.title.trim(), contact.company.trim()].filter(Boolean).join(contact.title.trim() && contact.company.trim() ? " at " : "");
