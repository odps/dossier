import type { Metadata } from "next";

import { currentBookmarkletKey, loadSavedAnswers } from "@/lib/form-filler/settings";
import { loadSettings } from "@/lib/settings-data";

import { FormFillerScreen } from "./form-filler-screen";

export const metadata: Metadata = { title: "Form filler" };

/** (Xperia fork) The "Fill with Dossier" bookmarklet and the answers saved for application forms (docs/form-filler.md). */
export default async function FormFillerPage() {
  const [bookmarkletKey, saved, settings] = await Promise.all([currentBookmarkletKey(), loadSavedAnswers(), loadSettings()]);
  return <FormFillerScreen bookmarkletKey={bookmarkletKey} saved={saved} autoFill={settings.formAutoFill === "approved"} />;
}
