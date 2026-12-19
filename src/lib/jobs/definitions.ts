import "server-only";

// Every job type, so the runner knows them all whatever started a job, even
// after a restart. Import each module that calls defineJob() here.
import "./read-posting";
import "./write-documents";
import "./write-application";
import "./regenerate-unit";
import "./refine";
import "./write-email";
import "./write-document";
import "./check-requirements";
import "./prepare-interview";
import "./write-message";
import "./zip-pdfs";
import "./import-profile";
import "./draft-reply";
import "@/lib/agent/jobs";
import "@/lib/agent/draft";
import "./score-posting";
import "./portal-search";
import "@/lib/startups/refresh";
import "@/lib/connector/draft";
import "@/lib/notifications/notify";
// (Xperia fork) The form filler's AI drafts, the check of which postings are
// still open, and the applications made ready to validate.
import "@/lib/form-filler/answers-job";
import "./posting-check";
import "@/lib/preparation/job";
