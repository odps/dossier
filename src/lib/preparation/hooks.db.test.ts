import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { candidateData } from "@/lib/agent/candidates";
import { MockProvider } from "@/lib/ai/providers/mock";
import { emit } from "@/lib/notifications/notify";
import { prisma as client } from "@/lib/prisma";
import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../../prisma/seed/built-ins";

import { startPreparingAfter } from "./job";

// (Xperia fork) Where a written application goes on to be prepared: after
// New application writes it, after the agent drafts one, and after Claude
// chat has one written or saves its own. Whether it starts is
// startPreparing's to say (job.db.test.ts).

vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  return { prisma: createTestClient() };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));
vi.mock("@/lib/notifications/notify", () => ({ emit: vi.fn(async () => 0) }));
vi.mock("@/lib/ai/config", () => ({ isAiConfigured: async () => true }));
vi.mock("@/lib/job-search/find", () => ({ fullText: vi.fn(async (posting: { description: string }) => posting.description) }));
const preparing = vi.hoisted(() => ({ job: null as string | null }));
vi.mock("./job", () => ({ startPreparingAfter: vi.fn(async () => preparing.job) }));
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  getAiProvider: async () =>
    new MockProvider({
      reply: async (call) => {
        switch (call.json?.name) {
          case "extracted_posting":
            return { title: "Data Engineer · Acme", company: "Acme", role: "Data Engineer", location: "Madrid", mode: "", salary: "", deadline: null, requirements: [], asksForReferences: false, language: "English", isPosting: true };
          case "posting_factors": {
            const { factorsAnswer } = await import("@/test/scoring");
            return factorsAnswer(call, "high");
          }
          case "tailored_resume":
            return { summary: "Data engineer.", roles: [], projects: [], skills: [], education: [] };
          case "cover_letter":
            return { recipient: "Acme", greeting: "Dear Acme team,", paragraphs: [{ label: "Opening", text: "Hello." }], signOff: "Regards," };
          default:
            throw new Error(`No answer for ${call.json?.name}`);
        }
      },
    }),
}));

const prisma = (): ReturnType<typeof createTestClient> => client;
const context = () => ({ id: "job", step: async () => {}, signal: new AbortController().signal });

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  vi.mocked(emit).mockClear();
  vi.mocked(startPreparingAfter).mockClear();
  preparing.job = null;
});
afterAll(() => prisma().$disconnect());

describe("after New application writes the documents", () => {
  it("goes on to be prepared", async () => {
    const { writeApplicationJob } = await import("@/lib/jobs/write-application");
    await prisma().application.create({ data: { id: "app-1", company: "Acme", role: "Data Engineer", language: "English", postingText: "Acme is hiring." } });
    await prisma().fact.create({ data: { applicationId: "app-1", text: "I don't have this: Kubernetes" } });
    await prisma().fact.create({ data: { applicationId: "app-1", text: "Relocating in January." } });
    await writeApplicationJob.run({ applicationId: "app-1", write: "both" }, context());
    expect(startPreparingAfter).toHaveBeenCalledWith("app-1");
    // What the user doesn't have isn't the note they gave.
    const [message] = await prisma().chatMessage.findMany({ where: { applicationId: "app-1" } });
    expect(message.text).toContain("“Relocating in January.”");
    expect(message.text).not.toContain("Kubernetes");
  });
});

describe("after the agent drafts one", () => {
  const candidate = (externalId: string) =>
    prisma().agentCandidate.create({
      data: candidateData({ source: "JSEARCH", externalId, title: "Data Engineer", company: "Acme", place: "Madrid", remote: false, salary: "", postedAt: null, url: `https://jobs.example/${externalId}`, via: "", description: "Acme is hiring a Data Engineer.", complete: true }, { score: 80, reasons: [], redFlags: [] }),
    });

  it("goes on to be prepared, and then the queue's notice says it's ready, not the draft's", async () => {
    const { agentDraftJob } = await import("@/lib/agent/draft");
    preparing.job = "prepare-job";
    const one = await candidate("x1");
    const { applicationId } = await agentDraftJob.run({ candidateId: one.id, auto: true }, context());
    expect(startPreparingAfter).toHaveBeenCalledWith(applicationId);
    expect(emit).not.toHaveBeenCalledWith("draft.ready", expect.anything());

    preparing.job = null;
    const two = await candidate("x2");
    await agentDraftJob.run({ candidateId: two.id, auto: true }, context());
    expect(emit).toHaveBeenCalledWith("draft.ready", expect.objectContaining({ company: "Acme" }));
  });
});

describe("after Claude chat has one written, or saves its own", () => {
  it("goes on to be prepared, as New application's does", async () => {
    const { connectorDraftJob } = await import("@/lib/connector/draft");
    // The job that writes it claims the application, so it's a real one.
    const job = await prisma().job.create({ data: { type: connectorDraftJob.type, input: {} } });
    const { applicationId } = await connectorDraftJob.run({ posting: "Acme is hiring a Data Engineer.", postingUrl: "", note: "", postingId: null, profileId: null }, { ...context(), id: job.id });
    expect(startPreparingAfter).toHaveBeenCalledWith(applicationId);

    vi.mocked(startPreparingAfter).mockClear();
    const { saveWrittenApplication } = await import("@/lib/connector/write");
    const saved = await saveWrittenApplication({
      posting: "Acme is hiring a Data Engineer.",
      postingUrl: "",
      postingId: null,
      details: { company: "Acme", role: "Data Engineer", location: "", mode: "", salary: "", deadline: null, language: "English" },
      resume: { summary: "Data engineer.", roles: [], projects: [], skills: [], education: [] },
      letter: { recipient: "", greeting: "", paragraphs: [{ label: "", text: "Hello." }], sign_off: "" },
      match: [],
      note: "",
    });
    expect(startPreparingAfter).toHaveBeenCalledWith(saved.applicationId);
  });
});
