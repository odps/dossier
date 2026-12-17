import "server-only";

import { z } from "zod";

import { atsFormUrl, atsRefFromUrl, parseAtsRef } from "@/lib/job-search/ats";
import { getPublicJson } from "@/lib/job-search/ats-http";

import type { FieldKind, ScannedField } from "./types";

// (Xperia fork) A form's questions before anyone opens it, from the hiring
// systems that publish them; any other form is read in the browser, by the
// bookmarklet. Greenhouse documents its answer; Workable's is the one its own
// page reads, so anything unexpected there just means "in the browser".

export type FormSource = { source: "GREENHOUSE"; board: string; jobId: string } | { source: "WORKABLE"; shortcode: string } | { source: "BROWSER" };

export function formSourceOf(input: { postingUrl: string; atsRef: string }): FormSource {
  const ref = parseAtsRef(input.atsRef) ?? atsRefFromUrl(input.postingUrl);
  if (ref?.system === "GREENHOUSE" && /^\d{1,20}$/.test(ref.id) && /^[\w.-]{1,100}$/.test(ref.board)) return { source: "GREENHOUSE", board: ref.board, jobId: ref.id };
  if (ref?.system === "WORKABLE" && /^[A-Za-z0-9]{4,40}$/.test(ref.id)) return { source: "WORKABLE", shortcode: ref.id };
  return { source: "BROWSER" };
}

// The same limits a page's own fields have in the /fill window (window.ts).
const MAX_FIELDS = 300;
const MAX_OPTIONS = 300;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
/** A site's words as plain text on one line, cut to `max`. */
const plain = (text: string | null | undefined, max: number) =>
  (text ?? "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name])
    .replace(/<[^<>]{0,2000}>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

type Found = { kind: FieldKind; label: string; name: string; description?: string; section?: string; options?: string[]; required: boolean; multiple?: boolean; maxLength?: number | null; accept?: string };

const scanned = (found: readonly Found[]): ScannedField[] =>
  found.slice(0, MAX_FIELDS).map((field, index) => ({
    id: `f${index}`,
    kind: field.kind,
    label: plain(field.label, 400),
    // Their pages name the control after the question, in its id or its name.
    name: field.name.slice(0, 400),
    htmlId: field.name.slice(0, 400),
    placeholder: "",
    autocomplete: "",
    description: plain(field.description, 400),
    section: plain(field.section, 200),
    options: (field.options ?? []).slice(0, MAX_OPTIONS).map((option) => plain(option, 200)).filter(Boolean),
    required: field.required,
    multiple: field.multiple ?? false,
    hasValue: false,
    maxLength: field.maxLength ?? null,
    accept: plain(field.accept, 300),
  }));

const greenhouseSchema = z.object({
  questions: z.array(
    z.object({
      label: z.string(),
      description: z.string().nullish(),
      required: z.boolean().nullish(),
      fields: z.array(z.object({ name: z.string(), type: z.string(), values: z.array(z.object({ label: z.string() })).nullish() })).min(1),
    }),
  ),
});

const GREENHOUSE_KINDS: Record<string, FieldKind> = { input_text: "text", textarea: "textarea", input_file: "file", multi_value_single_select: "select", multi_value_multi_select: "checkboxes" };

/**
 * The fields in Greenhouse's answer, or null when it isn't in the shape
 * expected. Its diversity surveys (compliance, demographic_questions) are
 * left out: they're the user's alone.
 */
export function fieldsFromGreenhouse(json: unknown): ScannedField[] | null {
  const parsed = greenhouseSchema.safeParse(json);
  if (!parsed.success) return null;
  const found = parsed.data.questions.flatMap((question): Found[] => {
    // A resume can be a file or pasted text: the file, when there's one.
    const field = question.fields.find((entry) => entry.type === "input_file") ?? question.fields[0];
    const kind = GREENHOUSE_KINDS[field.type];
    if (!kind) return [];
    return [{ kind, label: question.label, name: field.name, description: question.description ?? "", options: field.values?.map((value) => value.label), required: question.required ?? false, multiple: kind === "checkboxes" }];
  });
  return found.length > 0 ? scanned(found) : null;
}

const workableSchema = z.array(
  z.object({
    name: z.string().nullish(),
    fields: z.array(
      z.object({
        id: z.string(),
        label: z.string().nullish(),
        type: z.string(),
        required: z.boolean().nullish(),
        helper: z.string().nullish(),
        maxLength: z.number().int().positive().nullish(),
        options: z.array(z.object({ value: z.string() })).nullish(),
        singleOption: z.boolean().nullish(),
        onlyTrueAllowed: z.boolean().nullish(),
        supportedFileTypes: z.array(z.string()).nullish(),
      }),
    ),
  }),
);

const WORKABLE_KINDS: Record<string, FieldKind> = { text: "text", paragraph: "textarea", email: "email", phone: "tel", url: "url", number: "number", numeric: "number", date: "date", file: "file", boolean: "radio", dropdown: "select", multiple: "checkboxes", checkboxes: "checkboxes" };

/** The same for Workable's. Its repeated groups (each job, each degree) are for the resume's own import on the page. */
export function fieldsFromWorkable(json: unknown): ScannedField[] | null {
  const parsed = workableSchema.safeParse(json);
  if (!parsed.success) return null;
  const found = parsed.data.flatMap((section) =>
    section.fields.flatMap((field): Found[] => {
      const choice = field.type === "dropdown" || field.type === "multiple" || field.type === "checkboxes";
      // A box that can only be ticked is the privacy policy's.
      const kind = field.onlyTrueAllowed ? "checkbox" : choice && field.singleOption === false ? "checkboxes" : WORKABLE_KINDS[field.type];
      if (!kind) return [];
      return [
        {
          kind,
          label: field.label ?? (field.onlyTrueAllowed ? "Privacy policy" : field.id),
          name: field.id,
          description: field.helper ?? "",
          section: section.name ?? "",
          options: kind === "radio" ? ["Yes", "No"] : field.options?.map((option) => option.value),
          required: field.required ?? false,
          multiple: kind === "checkboxes",
          maxLength: field.maxLength ?? null,
          accept: field.supportedFileTypes?.join(","),
        },
      ];
    }),
  );
  return found.length > 0 ? scanned(found) : null;
}

/** "closed" when the posting is gone; "browser" when its form can only be read there. */
export async function readForm(
  source: FormSource,
  options?: { signal?: AbortSignal },
): Promise<{ state: "ok"; fields: ScannedField[]; url: string } | { state: "closed" } | { state: "browser" }> {
  if (source.source === "BROWSER") return { state: "browser" };
  const greenhouse = source.source === "GREENHOUSE";
  const answer = await getPublicJson(
    greenhouse
      ? `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.board)}/jobs/${source.jobId}?questions=true`
      : `https://apply.workable.com/api/v1/jobs/${source.shortcode}/form`,
    options,
  );
  if (answer.status === 404) return { state: "closed" };
  if (answer.status !== 200) return { state: "browser" };
  const fields = greenhouse ? fieldsFromGreenhouse(answer.json) : fieldsFromWorkable(answer.json);
  if (!fields) return { state: "browser" };
  // Workable's address is the same with or without the company's name.
  const url = greenhouse ? atsFormUrl({ system: "GREENHOUSE", board: source.board, id: source.jobId }) : `https://apply.workable.com/j/${source.shortcode}/apply`;
  return { state: "ok", fields, url };
}
