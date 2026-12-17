import { z } from "zod";

import type { PlannedField } from "./match";
import { PROTOCOL, PROTOCOL_VERSION, type FillValue, type FrameNote, type PageInfo, type ScannedField, type Unanswered } from "./types";

// (Xperia fork) The /fill window's side of the protocol: checking what the
// page sends (it's another site's word, so every field is checked and
// capped), and putting together what goes back once the user clicks Fill.

const text = (max: number) => z.string().max(max);

const fieldSchema = z.object({
  id: z.string().regex(/^f\d{1,4}$/),
  kind: z.enum(["text", "email", "tel", "url", "number", "date", "textarea", "select", "radio", "checkbox", "checkboxes", "file", "combobox", "buttons"]),
  label: text(400),
  name: text(400),
  htmlId: text(400),
  placeholder: text(400),
  autocomplete: text(100),
  description: text(400),
  section: text(200),
  options: z.array(text(200)).max(300),
  required: z.boolean(),
  multiple: z.boolean(),
  hasValue: z.boolean(),
  maxLength: z.number().int().positive().nullable(),
  accept: text(300),
}) satisfies z.ZodType<ScannedField>;

const formSchema = z.object({
  p: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("form"),
  key: text(100),
  page: z.object({ url: text(4000), title: text(500), lang: text(35) }) satisfies z.ZodType<PageInfo>,
  fields: z.array(fieldSchema).max(300),
  // The window links to these: web addresses only.
  frames: z.array(z.object({ host: text(260), url: text(4000).regex(/^https?:\/\//i) }) satisfies z.ZodType<FrameNote>).max(20),
  /** Missing from a bookmarklet older than BOOKMARKLET_BUILD. */
  build: z.number().int().min(1).max(10_000).optional(),
});
export type FormMessage = z.infer<typeof formSchema>;

const filledSchema = z.object({
  p: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("filled"),
  results: z.array(z.object({ id: text(20), ok: z.boolean(), why: text(300).optional() })).max(400),
});
export type FilledMessage = z.infer<typeof filledSchema>;

/** The page's message, if it's a well-formed one of this protocol. */
export function readPageMessage(data: unknown): FormMessage | FilledMessage | null {
  const form = formSchema.safeParse(data);
  if (form.success) return form.data;
  const filled = filledSchema.safeParse(data);
  return filled.success ? filled.data : null;
}

/** What the user changed in the window, or an AI draft they kept. */
export type RowEdit = { value: string; values?: string[]; by: "user" | "ai" };

/** Fields Dossier never fills, whatever the window says: consent boxes and sensitive questions. */
export const isLeftAlone = (row: PlannedField) => row.classification.type === "consent" || row.classification.type === "sensitive";

/** The value a field gets: the user's or the AI draft's when there is one, else Dossier's. Null for none. */
export function rowValue(row: PlannedField, edit: RowEdit | undefined): { value: string; values?: string[]; review: boolean } | null {
  if (isLeftAlone(row)) return null;
  if (edit) return edit.value === "" && !edit.values?.length ? null : { value: edit.value, values: edit.values, review: edit.by === "ai" };
  if ((row.status === "fill" || row.status === "review") && (row.value !== "" || row.values?.length)) return { value: row.value, values: row.values, review: row.status === "review" };
  return null;
}

/** Which document a file field takes, when it's to be attached. */
function fileFor(row: PlannedField, attach: { resume: boolean; letter: boolean }): "resume" | "letter" | null {
  if (row.classification.type !== "answer" || row.status !== "fill") return null;
  if (row.classification.key === "resumeFile" && attach.resume) return "resume";
  if (row.classification.key === "coverLetterFile" && attach.letter) return "letter";
  return null;
}

/** What to send the page: the values, the files to fetch and attach, and the fields left for the user. */
export function buildFill(
  fields: readonly ScannedField[],
  plan: readonly PlannedField[],
  edits: Readonly<Record<string, RowEdit>>,
  attach: { resume: boolean; letter: boolean },
): { values: FillValue[]; files: { id: string; doc: "resume" | "letter" }[]; unanswered: Unanswered[] } {
  const values: FillValue[] = [];
  const files: { id: string; doc: "resume" | "letter" }[] = [];
  const unanswered: Unanswered[] = [];
  plan.forEach((row, index) => {
    const field = fields[index];
    if (field.kind === "file") {
      const doc = fileFor(row, attach);
      if (doc) files.push({ id: row.id, doc });
      else if (row.status === "empty" && !field.hasValue) unanswered.push({ id: row.id });
      return;
    }
    const value = rowValue(row, edits[row.id]);
    if (value) values.push({ id: row.id, ...value });
    else if (row.status === "empty" && !field.hasValue) unanswered.push({ id: row.id });
  });
  return { values, files, unanswered };
}

/** A file name from a Content-Disposition header, preferring its UTF-8 form. */
export function fileNameFrom(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      // Fall through to the plain name.
    }
  }
  return /filename="([^"]+)"/i.exec(header)?.[1] ?? fallback;
}
