import { type NextRequest, NextResponse } from "next/server";

import { loadDocumentExport, type DownloadDoc } from "@/lib/document-export";
import { resolveFileName } from "@/lib/file-name";
import { holdPdf, pdfDownload } from "@/lib/pdf/downloads";
import { withPdfInfo } from "@/lib/pdf/info";
import { countPdfPages, printBasePath } from "@/lib/pdf/pages";
import { renderPdf } from "@/lib/pdf/render";
import { loadProfileSettings, profileIdOr } from "@/lib/profiles";
import { route } from "@/lib/route";
import { FIT_LEVELS } from "@/lib/themes";

const DOCS: readonly DownloadDoc[] = ["base", "resume", "letter"];

const notFound = (error: string) => NextResponse.json({ error }, { status: 404 });

/**
 * Downloads a document as a PDF (RES-5, APP-12): `?doc=base` for the base
 * resume, `?doc=resume&application={id}` or `?doc=letter&application={id}`
 * for an application's tailored resume or cover letter. The file is named
 * with Settings → PDF file name (SET-8).
 */
export const GET = route(async (request) => {
  const rendered = await renderRequested(request);
  return rendered instanceof Response ? rendered : pdfDownload(rendered.pdf, rendered.fileName);
});

/**
 * Renders the same documents and holds the PDF for a few minutes, answering
 * with the link to download it from: `{ url }`. The download button uses
 * this, so the browser saves the file from a link of its own.
 */
export const POST = route(async (request) => {
  const rendered = await renderRequested(request);
  if (rendered instanceof Response) return rendered;
  return NextResponse.json({ url: `/api/pdf/${holdPdf(rendered.pdf, rendered.fileName)}` });
});

/**
 * The PDF and file name of the document the query asks for, or a 404
 * response. (Xperia fork) The PDF carries the person's name, what it's for
 * and the resume's top skills as its properties, not the browser's
 * (withPdfInfo); loadDocumentExport checks the document is there first.
 */
async function renderRequested(request: NextRequest): Promise<{ pdf: Uint8Array; fileName: string } | Response> {
  const params = request.nextUrl.searchParams;
  const doc = params.get("doc") as DownloadDoc;
  if (!DOCS.includes(doc)) return notFound("There's no such document to download.");
  const asked = { profileId: params.get("profile"), applicationId: params.get("application") };
  const loaded = await loadDocumentExport(doc, asked);
  if ("error" in loaded) return notFound(loaded.error);

  let pdf: Uint8Array;
  if (doc === "base") {
    // A profile's own Base resume (E24-2), the first one's without `&profile=`.
    const profileId = await profileIdOr(asked.profileId);
    const own = await loadProfileSettings(profileId);
    // "Fit to one page" (public issue 69): squeezed a step at a time until it fits, as the preview does.
    pdf = await renderPdf(printBasePath(0, profileId));
    for (let fit = 1; own.fitBaseResume && fit <= FIT_LEVELS && countPdfPages(pdf) > 1; fit++) pdf = await renderPdf(printBasePath(fit, profileId));
  } else {
    // loadDocumentExport found the application, so the id is one.
    pdf = await renderPdf(`/print/${doc}/${asked.applicationId}`);
  }
  return { pdf: withPdfInfo(pdf, loaded.info), fileName: resolveFileName(loaded.pattern, loaded.file) };
}
