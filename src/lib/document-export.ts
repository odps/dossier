import "server-only";

import { DocumentKind, type PaperSize } from "@/generated/prisma/enums";
import { loadDocuments } from "@/lib/application-documents";
import { documentLabels } from "@/lib/document-labels";
import { documentLanguage } from "@/lib/document-language";
import type { FileNameContext } from "@/lib/file-name";
import { defaultFrame, withFrame } from "@/lib/letter-frame";
import { pdfSubject, pdfTitle, type PdfInfo } from "@/lib/pdf/info";
import { prisma } from "@/lib/prisma";
import { loadProfile } from "@/lib/profile-data";
import { loadProfileSettings, profileIdOr } from "@/lib/profiles";
import { resumeContent } from "@/lib/resume-content";
import { blocksText, letterBlocks, resumeBlocks, resumeKeywords, type Block } from "@/lib/resume-export";
import { loadSettings } from "@/lib/settings-data";
import { TONES } from "@/lib/tones";

// (Xperia fork) What a downloaded document is made of, beyond its print
// page: the blocks of its Word and text copies (resume-export.ts), the
// properties every copy carries (the PDF's too), and what its file is named
// from. The PDF, Word and text downloads read the same, so they agree.

/** The documents that can be downloaded, by their `doc=` value. */
export type DownloadDoc = "base" | "resume" | "letter";

export type DocumentExport = {
  blocks: Block[];
  info: Required<Pick<PdfInfo, "title">> & PdfInfo;
  /** The language tag, e.g. "en-US", and whether it reads right to left. */
  language: string;
  rtl: boolean;
  paper: PaperSize;
  /** For resolveFileName, with Settings' pattern. */
  file: FileNameContext;
  pattern: string;
};

/** Application ids are cuids. */
const APPLICATION_ID = /^[a-z0-9]{1,64}$/i;


/**
 * The document asked for, or a message for a 404: the base resume of a
 * profile (the first without `profileId`), or an application's tailored
 * resume or cover letter.
 */
export async function loadDocumentExport(doc: DownloadDoc, { profileId, applicationId }: { profileId?: string | null; applicationId?: string | null }, date = new Date()): Promise<DocumentExport | { error: string }> {
  if (doc === "base") {
    const id = await profileIdOr(profileId ?? null);
    const [profile, own, settings] = await Promise.all([loadProfile(id), loadProfileSettings(id), loadSettings()]);
    const labels = documentLabels(own.resumeLanguage);
    const content = resumeContent(profile, { includeReferences: settings.includeRefs, showPhoto: false }, labels);
    const blocks = resumeBlocks(content, { sections: own.resumeSections, labels });
    const name = profile.basics.name.trim();
    return {
      blocks,
      info: { title: pdfTitle(name, DocumentKind.RESUME), author: name, subject: content.headline, keywords: resumeKeywords(content) },
      language: labels.locale,
      rtl: documentLanguage(own.resumeLanguage, blocksText(blocks)).dir === "rtl",
      paper: settings.paper,
      // The headline names the job a base resume is for, in the file name too.
      file: { name, role: content.headline, doc: DocumentKind.RESUME, date },
      pattern: settings.fileNamePattern,
    };
  }

  const exists = applicationId && APPLICATION_ID.test(applicationId) ? await prisma.application.count({ where: { id: applicationId } }) : 0;
  if (!applicationId || !exists) return { error: "That application no longer exists." };
  const { application, profile, settings, resume, letter, includeReferences, sections, letterDate } = await loadDocuments(applicationId);
  const labels = documentLabels(application.language);
  const name = profile.basics.name.trim();
  const subject = pdfSubject(application.role, application.company);
  const file = { name, company: application.company, role: application.role, date };

  if (doc === "resume") {
    if (!resume) return { error: "This application has no tailored resume." };
    const content = resumeContent(profile, { units: resume.units, includeReferences, showPhoto: false }, labels);
    const blocks = resumeBlocks(content, { sections, labels });
    return {
      blocks,
      info: { title: pdfTitle(name, DocumentKind.RESUME), author: name, subject, keywords: resumeKeywords(content) },
      language: labels.locale,
      rtl: documentLanguage(application.language, blocksText(blocks)).dir === "rtl",
      paper: settings.paper,
      file: { ...file, doc: DocumentKind.RESUME },
      pattern: settings.fileNamePattern,
    };
  }

  if (!letter) return { error: "This application has no cover letter." };
  const frame = defaultFrame({ basics: profile.basics, company: application.company, location: application.location, date: letterDate, dateFormat: settings.dateFormat, labels });
  const blocks = letterBlocks(withFrame(letter.units, frame), TONES[application.tone].signOff);
  return {
    blocks,
    info: { title: pdfTitle(name, DocumentKind.COVER_LETTER), author: name, subject },
    language: labels.locale,
    rtl: documentLanguage(application.language, blocksText(blocks)).dir === "rtl",
    paper: settings.paper,
    file: { ...file, doc: DocumentKind.COVER_LETTER },
    pattern: settings.fileNamePattern,
  };
}
