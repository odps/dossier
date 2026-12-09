import type { DateFormat, PaperSize, Tone } from "@/generated/prisma/enums";
import type { DocumentData } from "@/lib/application-documents";
import { photoShownFor } from "@/lib/photo";
import type { ProfileData } from "@/lib/profile";
import type { SectionLayout } from "@/lib/resume-sections";
import { withoutSidebar } from "@/lib/themes";

import { CoverLetterDocument } from "./cover-letter-document";
import type { UnitRenderer } from "./document-page";
import { ResumeDocument } from "./resume-document";

// An application's tailored documents, drawn the same way on its page and
// for its PDFs (E8-8); only the page passes a unit renderer.

export function TailoredResume({
  resume,
  profile,
  paper,
  followThemeLayout,
  showPhoto,
  location = "",
  language,
  includeReferences,
  sections,
  atsSafe = false,
  renderUnit,
}: {
  resume: DocumentData;
  profile: ProfileData;
  paper: PaperSize;
  /** The theme's own layout, sidebar included; otherwise its sidebar folds into a single column (APP-4). */
  followThemeLayout: boolean;
  /** The application's Photo switch (#224); null follows the profile, and the posting's country (Xperia fork, photoShownFor). */
  showPhoto: boolean | null;
  /** The posting's location, for the photo's default. */
  location?: string;
  language: string;
  includeReferences: boolean;
  /** Its sections' order and which are off (#297). */
  sections: SectionLayout;
  /** (Xperia fork) Settings' ATS-safe layout. */
  atsSafe?: boolean;
  renderUnit?: UnitRenderer;
}) {
  return (
    <ResumeDocument
      theme={resume.theme}
      profile={profile}
      paper={paper}
      units={resume.units}
      layout={followThemeLayout ? undefined : withoutSidebar(resume.theme.layout)}
      showPhoto={showPhoto ?? photoShownFor(profile.photo, location)}
      language={language}
      includeReferences={includeReferences}
      sections={sections}
      atsSafe={atsSafe}
      renderUnit={renderUnit}
    />
  );
}

export function TailoredLetter({
  letter,
  profile,
  paper,
  company,
  location,
  tone,
  date,
  dateFormat,
  language,
  renderUnit,
}: {
  letter: DocumentData;
  profile: ProfileData;
  paper: PaperSize;
  company: string;
  location: string;
  tone: Tone;
  date: Date;
  dateFormat: DateFormat;
  language: string;
  renderUnit?: UnitRenderer;
}) {
  return (
    <CoverLetterDocument
      theme={letter.theme}
      paper={paper}
      basics={profile.basics}
      units={letter.units}
      company={company}
      location={location}
      tone={tone}
      date={date}
      dateFormat={dateFormat}
      language={language}
      renderUnit={renderUnit}
    />
  );
}
