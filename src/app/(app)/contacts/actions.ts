"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ApplicationChannel, ContactRelationship, RejectionReason } from "@/generated/prisma/enums";
import { action, ActionError } from "@/lib/action";
import { contactFieldsSchema } from "@/lib/contacts";
import { prisma } from "@/lib/prisma";

// Xperia fork: contacts and referrals (src/lib/contacts.ts), and where an
// application came from and why it was rejected. Every change refreshes the
// Contacts screen, the application's page and the dashboard, whose funnel
// breaks down by channel.

const CONTACT_GONE = "That contact no longer exists. Reload the page.";
const APPLICATION_GONE = "That application no longer exists.";

function refresh(applicationId?: string) {
  revalidatePath("/contacts");
  if (applicationId) revalidatePath(`/applications/${applicationId}`);
}

async function ownApplication(id: string): Promise<string> {
  if (!(await prisma.application.count({ where: { id } }))) throw new ActionError(APPLICATION_GONE);
  return id;
}

/**
 * Adds a contact, or saves one's changes. With an application, a new
 * contact is linked to it at once, in the part given.
 */
export const saveContact = action(
  contactFieldsSchema.extend({
    id: z.string().min(1).optional(),
    applicationId: z.string().min(1).optional(),
    role: z.enum(ContactRelationship).nullable().optional(),
  }),
  async ({ id, applicationId, role, ...fields }) => {
    if (id) {
      const { count } = await prisma.contact.updateMany({ where: { id }, data: fields });
      if (count === 0) throw new ActionError(CONTACT_GONE);
      refresh(applicationId);
      return { id };
    }
    if (applicationId) await ownApplication(applicationId);
    const contact = await prisma.contact.create({
      data: { ...fields, ...(applicationId ? { applications: { create: { applicationId, role: role ?? null } } } : {}) },
      select: { id: true },
    });
    refresh(applicationId);
    return contact;
  },
);

/** Deletes a contact for good: it leaves every application, and one it referred forgets who did. */
export const deleteContact = action(z.object({ id: z.string().min(1) }), async ({ id }, { toast }) => {
  const { count } = await prisma.contact.deleteMany({ where: { id } });
  if (count === 0) throw new ActionError(CONTACT_GONE);
  refresh();
  revalidatePath("/applications", "layout");
  toast("Contact deleted.");
  return null;
});

/** "I wrote to them": when the user last contacted them, by hand. */
export const markContacted = action(z.object({ id: z.string().min(1), applicationId: z.string().min(1).optional() }), async ({ id, applicationId }) => {
  const { count } = await prisma.contact.updateMany({ where: { id }, data: { lastContactedAt: new Date() } });
  if (count === 0) throw new ActionError(CONTACT_GONE);
  refresh(applicationId);
  return null;
});

/** Links a contact to an application, in a part of their own, or changes that part. */
export const linkContact = action(
  z.object({ applicationId: z.string().min(1), contactId: z.string().min(1), role: z.enum(ContactRelationship).nullable() }),
  async ({ applicationId, contactId, role }) => {
    await ownApplication(applicationId);
    if (!(await prisma.contact.count({ where: { id: contactId } }))) throw new ActionError(CONTACT_GONE);
    await prisma.applicationContact.upsert({
      where: { applicationId_contactId: { applicationId, contactId } },
      create: { applicationId, contactId, role },
      update: { role },
    });
    refresh(applicationId);
    return null;
  },
);

/** Takes a contact off an application; the contact stays. */
export const unlinkContact = action(z.object({ applicationId: z.string().min(1), contactId: z.string().min(1) }), async ({ applicationId, contactId }) => {
  await prisma.applicationContact.deleteMany({ where: { applicationId, contactId } });
  // Someone who isn't in it any more didn't refer it either.
  await prisma.application.updateMany({ where: { id: applicationId, referredById: contactId }, data: { referredById: null } });
  refresh(applicationId);
  return null;
});

/**
 * Where an application came from, and who referred the user. Naming a
 * referrer links them to it as the referrer, and makes it a referral when
 * nothing else was said.
 */
export const setApplicationSource = action(
  z.object({ applicationId: z.string().min(1), channel: z.enum(ApplicationChannel).nullable(), referredById: z.string().min(1).nullable() }),
  async ({ applicationId, channel, referredById }) => {
    await ownApplication(applicationId);
    if (referredById && !(await prisma.contact.count({ where: { id: referredById } }))) throw new ActionError(CONTACT_GONE);
    await prisma.$transaction(async (tx) => {
      await tx.application.update({
        where: { id: applicationId },
        data: { channel: channel ?? (referredById ? ApplicationChannel.REFERRAL : null), referredById },
      });
      if (referredById) {
        await tx.applicationContact.upsert({
          where: { applicationId_contactId: { applicationId, contactId: referredById } },
          create: { applicationId, contactId: referredById, role: ContactRelationship.REFERRER },
          update: {},
        });
      }
    });
    refresh(applicationId);
    // The funnel breaks down by channel.
    revalidatePath("/");
    return null;
  },
);

/** Why an application was rejected, with the user's own words. */
export const setRejectionReason = action(
  z.object({ applicationId: z.string().min(1), reason: z.enum(RejectionReason).nullable(), note: z.string().trim().max(2000) }),
  async ({ applicationId, reason, note }) => {
    const { count } = await prisma.application.updateMany({ where: { id: applicationId }, data: { rejectionReason: reason, rejectionNote: note } });
    if (count === 0) throw new ActionError(APPLICATION_GONE);
    refresh(applicationId);
    return null;
  },
);
