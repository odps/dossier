import type { Metadata } from "next";

import { verifySession } from "@/lib/auth/session";
import { pageOrigin } from "@/lib/form-filler/origin";

import { FillScreen } from "./fill-screen";

export const metadata: Metadata = { title: "Fill a form" };

/**
 * (Xperia fork) The window the "Fill with Dossier" bookmarklet opens
 * (docs/form-filler.md): the career site's form, what Dossier would put in
 * each field, and the Fill button. `?from=` is the site's origin. Opened
 * without one, or not by the current bookmarklet, it only offers the
 * answers to copy. Outside the sidebar's layout: it's a small window.
 */
export default async function FillPage({ searchParams }: PageProps<"/fill">) {
  await verifySession();
  const { from } = await searchParams;
  return (
    <main className="min-h-screen bg-surface">
      <FillScreen from={pageOrigin(typeof from === "string" ? from : null)} />
    </main>
  );
}
