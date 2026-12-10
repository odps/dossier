import "server-only";

import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";

import { ActionError, type ActionResult } from "@/lib/action";
import { logServerError } from "@/lib/log";
import { openProfileId, profileNamed, type ProfileSummary } from "@/lib/profiles";
import { prisma } from "@/lib/prisma";

// (Xperia fork) What the settings, profile and account tools share
// (settings-tools.ts, profile-tools.ts, account-tools.ts): their answers,
// paging, confirmation and the profile they act on. Every change goes
// through the same Server Action the screen uses, so a tool can't save
// anything the screen couldn't; /api/mcp has checked who's asking, and
// createDossierServer() runs each tool as signed in (asSignedIn).
//
// Names: dossier_<area>[_<object>]_<verb>, in snake_case, like their inputs
// and answers. Verbs: get and list read; update changes some fields of one
// thing, leaving the rest; save adds one (without id) or changes it (with
// id); delete removes, only with confirm: true; set writes a secret, which
// never comes back; run and test start something.

/** Who /api/mcp let in: the homeserver gateway's account, or an app signed in with Dossier's own OAuth. */
export type Caller = { via: "gateway"; user: string } | { via: "oauth"; clientId: string };

export type SuiteContext = { origin: string; caller: Caller; linkTo: (path: string) => string };

const answer = (value: unknown): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
const failure = (message: string): CallToolResult => ({ content: [{ type: "text", text: message }], isError: true });

/** A Server Action's error as the user would read it, with each field's problem. */
function actionError(result: Extract<ActionResult<unknown>, { ok: false }>): string {
  const fields = Object.entries(result.fieldErrors ?? {})
    .filter(([, messages]) => messages && messages.length > 0)
    .map(([field, messages]) => `${field}: ${messages!.join(" ")}`);
  return fields.length > 0 ? `${result.error} ${fields.join("; ")}` : result.error;
}

/** Thrown inside a tool to answer with an error (an action that failed, an id that isn't there). */
export class ToolError extends Error {
  override name = "ToolError";
}

/** A Server Action's data, or a ToolError with its message. */
export async function via<T>(result: Promise<ActionResult<T>>): Promise<T> {
  const settled = await result;
  if (!settled.ok) throw new ToolError(actionError(settled));
  return settled.data;
}

/**
 * Runs a tool's work and answers with what it returns. A ToolError or an
 * ActionError is the user's message; anything else is logged without its
 * data (logServerError) and answered in general terms, since its message
 * may hold what was being saved.
 */
export async function tool(name: string, work: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return answer(await work());
  } catch (error) {
    if (error instanceof ToolError || error instanceof ActionError) return failure(error.message);
    logServerError(`MCP ${name}`, error);
    return failure("Dossier couldn't do that just now. Try again, or do it in Dossier itself.");
  }
}

/** offset and limit, for the tools that list. */
export const paging = {
  offset: z.number().int().min(0).max(10_000).default(0).describe("How many to skip, from next_offset of the page before"),
  limit: z.number().int().min(1).max(100).default(25).describe("How many to return, at most 100"),
};

/** One page of a list, with where the next starts (null on the last). */
export function page<T>(items: readonly T[], offset: number, limit: number) {
  const shown = items.slice(offset, offset + limit);
  return { items: shown, total: items.length, offset, next_offset: offset + shown.length < items.length ? offset + shown.length : null };
}

/** The confirmation a destructive tool asks for. */
export const confirm = z.literal(true).describe("Must be true. Ask the user first: this can't be undone from here.");

/** The profile input every profile tool takes. */
export const profileInput = z
  .string()
  .max(200)
  .optional()
  .describe("The profile's name or id, as dossier_profiles_list gives them; without it, the one Dossier has open (dossier_profiles_switch changes it)");

/** The profile asked for by name or id, else the open one; a ToolError naming them all when it's unknown. */
export async function chooseProfile(asked: string | undefined): Promise<ProfileSummary> {
  if (asked?.trim()) {
    const found = await profileNamed(asked);
    if ("error" in found) throw new ToolError(found.error);
    return found;
  }
  const id = await openProfileId();
  const row = await prisma.profile.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } });
  return row;
}

/** Leaves out the keys whose value is undefined, so a partial update only touches what was given. */
export function given<T extends Record<string, unknown>>(values: T): Partial<T> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Partial<T>;
}
