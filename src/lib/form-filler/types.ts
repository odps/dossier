// (Xperia fork) The form filler: what the bookmarklet on a career site and
// Dossier's /fill window say to each other. Shared by the bookmarklet's
// build, the /fill window and the tests, so it imports nothing.

/** Marks every message of this protocol, so the windows ignore anything else posted to them. */
export const PROTOCOL = "dossier-fill";
/** Raise when a message's shape changes; each side ignores versions it doesn't know. */
export const PROTOCOL_VERSION = 1;

/** The name of the /fill window, so clicking the bookmarklet again reuses it. */
export const FILL_WINDOW_NAME = "dossier-fill";

/** What kind of control a field is, as the bookmarklet found it. */
export type FieldKind =
  | "text"
  | "email"
  | "tel"
  | "url"
  | "number"
  | "date"
  | "textarea"
  | "select"
  | "radio"
  | "checkbox"
  | "checkboxes"
  | "file"
  | "combobox";

/** One field of the form on the page: a control, or a group of radios or checkboxes with one name. */
export type ScannedField = {
  /** "f0", "f1"…: the bookmarklet's own numbering, used to fill it later. */
  id: string;
  kind: FieldKind;
  /** The text a person reads as its label. */
  label: string;
  /** The control's name and id attributes, which often say what it is. */
  name: string;
  htmlId: string;
  placeholder: string;
  /** The autocomplete attribute, the strongest hint when a site sets it. */
  autocomplete: string;
  /** Help text tied to it (aria-describedby). */
  description: string;
  /** The heading or legend of the part of the form it's in. */
  section: string;
  /** For selects, radios and checkbox groups: each choice's text, as shown. */
  options: string[];
  required: boolean;
  /** A select or checkbox group that takes several choices. */
  multiple: boolean;
  /** Whether it already has a value on the page; its value itself never leaves the page. */
  hasValue: boolean;
  maxLength: number | null;
  /** For file inputs: what it accepts, e.g. ".pdf,.docx". */
  accept: string;
};

/** A frame of another site on the page, which the bookmarklet can't reach. */
export type FrameNote = { host: string; url: string };

/** The page, as the bookmarklet describes it to Dossier. */
export type PageInfo = { url: string; title: string; lang: string };

/** A value for one field, sent to the page once the user clicks Fill. */
export type FillValue = {
  id: string;
  /** Text for text fields; an option's text for selects and radios; "true" or "false" for a checkbox. */
  value: string;
  /** For checkbox groups and multiple selects: the options to tick. */
  values?: string[];
  /** Filled, but the user should look at it (amber rather than green). */
  review: boolean;
};

/** A file for a file input: the tailored resume or cover letter as a PDF. */
export type FillFile = { id: string; name: string; type: string; data: ArrayBuffer; review: boolean };

/** How filling one field went on the page. */
export type FillResult = { id: string; ok: boolean; why?: string };

/** Fields the user has to see to on the page: ones Dossier had no answer for. */
export type Unanswered = { id: string };

export type PageMessage =
  | { p: typeof PROTOCOL; v: typeof PROTOCOL_VERSION; type: "form"; key: string; page: PageInfo; fields: ScannedField[]; frames: FrameNote[] }
  | { p: typeof PROTOCOL; v: typeof PROTOCOL_VERSION; type: "filled"; results: FillResult[] };

export type DossierMessage =
  | { p: typeof PROTOCOL; v: typeof PROTOCOL_VERSION; type: "hello" }
  | { p: typeof PROTOCOL; v: typeof PROTOCOL_VERSION; type: "rescan" }
  | {
      p: typeof PROTOCOL;
      v: typeof PROTOCOL_VERSION;
      type: "fill";
      values: FillValue[];
      files: FillFile[];
      /** Fields left empty for the user, to highlight. */
      unanswered: Unanswered[];
    };
