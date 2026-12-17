import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { loadQueue } from "@/lib/preparation/queue";

import { QueueScreen } from "./queue-screen";

export const metadata: Metadata = { title: "Ready to validate" };

/**
 * (Xperia fork) "Ready to validate": the day's one screen. First what only
 * the user can answer, then a card per application with its documents, its
 * form's answers and the link to send it. Nothing is sent from here.
 */
export default async function QueuePage() {
  return (
    <>
      <PageHeader title="Ready to validate" description="Answer what Dossier couldn't, look over each application, then open its form. You're always the one who sends it." />
      <QueueScreen {...await loadQueue()} />
    </>
  );
}
