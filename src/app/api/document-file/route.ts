import { NextResponse } from "next/server";

import { loadDocumentExport, type DownloadDoc } from "@/lib/document-export";
import { docxFile } from "@/lib/docx";
import { contentDisposition, resolveFileName } from "@/lib/file-name";
import { blocksText } from "@/lib/resume-export";
import { route } from "@/lib/route";

const FORMATS = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
} as const;

const DOCS: readonly DownloadDoc[] = ["base", "resume", "letter"];

/**
 * (Xperia fork) A document as a Word file or plain text, for job portals that
 * read those better than a PDF: `?format=docx` or `?format=txt`, with `doc=`
 * and `profile=` or `application=` as /api/pdf takes them. Named like the
 * PDF, with the file's own extension.
 */
export const GET = route(async (request) => {
  const params = request.nextUrl.searchParams;
  const doc = params.get("doc") as DownloadDoc;
  const format = params.get("format");
  if (!DOCS.includes(doc) || (format !== "docx" && format !== "txt")) {
    return NextResponse.json({ error: "There's no such document to download." }, { status: 404 });
  }
  const loaded = await loadDocumentExport(doc, { profileId: params.get("profile"), applicationId: params.get("application") });
  if ("error" in loaded) return NextResponse.json({ error: loaded.error }, { status: 404 });

  const body =
    format === "docx"
      ? docxFile(loaded.blocks, { ...loaded.info, author: loaded.info.author ?? "", language: loaded.language, rtl: loaded.rtl, paper: loaded.paper, date: loaded.file.date })
      : // No byte order mark: some portals would read it as the start of the name.
        new TextEncoder().encode(blocksText(loaded.blocks, loaded.language));
  return new Response(Buffer.from(body), {
    headers: { "content-type": FORMATS[format], "content-disposition": contentDisposition(resolveFileName(loaded.pattern, loaded.file, format)) },
  });
});
