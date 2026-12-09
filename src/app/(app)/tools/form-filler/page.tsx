import type { Metadata } from "next";

import { currentBookmarkletKey, loadSavedAnswers } from "@/lib/form-filler/settings";

import { FormFillerScreen } from "./form-filler-screen";

export const metadata: Metadata = { title: "Form filler" };

/** (Xperia fork) The "Fill with Dossier" bookmarklet and the answers saved for application forms (docs/form-filler.md). */
export default async function FormFillerPage() {
  const [bookmarkletKey, saved] = await Promise.all([currentBookmarkletKey(), loadSavedAnswers()]);
  return <FormFillerScreen bookmarkletKey={bookmarkletKey} saved={saved} />;
}
