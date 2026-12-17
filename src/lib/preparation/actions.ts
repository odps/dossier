"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";

import { preparedAnswerSchema } from "./types";

// (Xperia fork) The queue's actions. None of them sends an application or
// marks one as sent. TODO(F6): each says it isn't available until then.

const id = z.string().min(1).max(64);
const NOT_YET = "That isn't available yet.";

/** "Prepare to send": makes an application ready, whatever the month's AI budget. */
export const prepareToSend = action(z.object({ id }), async (): Promise<{ jobId: string | null }> => {
  throw new ActionError(NOT_YET);
});

/** Changes one prepared answer; an application already validated has to be validated again. */
export const savePreparedAnswer = action(
  z.object({ id, ref: preparedAnswerSchema.shape.ref, value: preparedAnswerSchema.shape.value, values: preparedAnswerSchema.shape.values }),
  async (): Promise<null> => {
    throw new ActionError(NOT_YET);
  },
);

/** "Open the form": the user validated it. */
export const approvePreparation = action(z.object({ id }), async (): Promise<null> => {
  throw new ActionError(NOT_YET);
});

/** "Later": out of the queue for a week. */
export const snoozePreparation = action(z.object({ id }), async (): Promise<null> => {
  throw new ActionError(NOT_YET);
});

/** "Not this one": out of the queue; a draft of the job agent's is dismissed. */
export const dropPreparation = action(z.object({ id }), async (): Promise<null> => {
  throw new ActionError(NOT_YET);
});

/** "Which of these jobs count as experience for this profile?" */
export const saveRelevantRoles = action(z.object({ profileId: id, roleIds: z.array(id).max(200) }), async (): Promise<null> => {
  throw new ActionError(NOT_YET);
});
