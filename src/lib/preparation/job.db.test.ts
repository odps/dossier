import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AiError } from "@/lib/ai/errors";
import { MockProvider } from "@/lib/ai/providers/mock";
import type { JobContext } from "@/lib/jobs/runner";
import { emit } from "@/lib/notifications/notify";
import { saveSettings } from "@/lib/settings-data";
import { formQuestionKey } from "@/lib/questions/store";
import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { prepareApplicationJob, resetInterruptedPreparations, resumeWaitingPreparations, startPreparing } from "./job";
import { reviewDocuments } from "./review";
import { loadPreparation } from "./store";

// (Xperia fork) Preparing an application: the form read from Greenhouse, its
// answers from the profile, the AI and the user, and what only the user can
// say asked once. It never sends anything nor changes the application.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));
vi.mock("@/lib/notifications/notify", () => ({ emit: vi.fn(async () => 0) }));
// Jobs are recorded, not run: each test runs the job itself.
vi.mock("@/lib/jobs/runner", async () => {
  const { JobStatus } = await import("@/generated/prisma/enums");
  return {
    defineJob: <T,>(definition: T) => definition,
    startJob: async (definition: { type: string }, input: object, options: { key?: string; applicationId?: string }) =>
      (await db.client!.job.create({ data: { type: definition.type, key: options.key, applicationId: options.applicationId, input, status: JobStatus.QUEUED } })).id,
    findUnfinishedJobs: async (key: string) => db.client!.job.findMany({ where: { key, status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] } }, select: { id: true, type: true, input: true } }),
  };
});
vi.mock("./review", () => ({ reviewDocuments: vi.fn(async () => "reviewed") }));
const open = vi.hoisted(() => ({ state: "open" as "open" | "closed" | "unknown" }));
vi.mock("@/lib/job-search/open-check", () => ({
  checkOpen: vi.fn(async () => ({ state: open.state, checkedAt: new Date(), atsRef: null, signals: { misses: 0, how: "" } })),
  saveOpenCheck: vi.fn(async () => {}),
}));
const http = vi.hoisted(() => ({ answer: undefined as unknown }));
vi.mock("@/lib/job-search/ats-http", () => ({ getPublicJson: vi.fn(async () => http.answer) }));
const budget = vi.hoisted(() => ({ ok: true }));
vi.mock("@/lib/ai/budget", () => ({ automaticAiBudget: vi.fn(async () => ({ spent: 0, limit: 5, allowedNow: 5, ok: budget.ok })) }));
const ai = vi.hoisted(() => ({ provider: undefined as unknown }));
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => ai.provider }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ creativity: "BALANCED", strict: false, language: null }) }));

const prisma = () => db.client!;
const context = (id = "job-1"): JobContext => ({ id, step: async () => {}, signal: new AbortController().signal });
const run = (applicationId = "acme", auto = false, id = "job-1") => prepareApplicationJob.run({ applicationId, auto }, context(id));

const question = (label: string, name: string, type: string, required: boolean, values: string[] = []) => ({ label, required, description: null, fields: [{ name, type, values: values.map((value) => ({ label: value, value })) }] });
const GREENHOUSE = {
  questions: [
    question("First Name", "first_name", "input_text", true),
    question("Email", "email", "input_text", true),
    question("Phone", "phone", "input_text", false),
    question("Resume/CV", "resume", "input_file", true),
    question("Why do you want to join Acme?", "question_1", "textarea", true),
    question("How did you hear about this job?", "question_2", "input_text", true),
    question("I agree to the privacy policy", "question_3", "multi_value_single_select", true, ["Yes"]),
  ],
};
const WHY = "I build payment systems for small shops, as Acme does.";
let calls: string[];

beforeEach(async () => {
  await resetDatabase(prisma());
  vi.clearAllMocks();
  Object.assign(open, { state: "open" });
  Object.assign(budget, { ok: true });
  http.answer = { status: 200, json: GREENHOUSE };
  calls = [];
  ai.provider = new MockProvider({
    reply: (call) => {
      calls.push(call.json?.name ?? "text");
      return { answers: [{ id: "f4", value: WHY, evidence: "Builds payment systems for small shops", missing: "" }] };
    },
  });
  await prisma().profileField.createMany({ data: [{ key: "name", value: "Ada Example" }, { key: "email", value: "ada@example.com" }, { key: "phone", value: "+34 600 111 222" }] });
  await prisma().profile.update({ where: { id: TEST_PROFILE_ID }, data: { summary: "Builds payment systems for small shops." } });
  await prisma().application.create({
    data: { id: "acme", profileId: TEST_PROFILE_ID, company: "Acme", role: "Backend Engineer", postingUrl: "https://job-boards.greenhouse.io/acme/jobs/123456", postingText: "Acme builds payments.", documents: { create: [{ kind: "RESUME", units: [{ id: "summary", label: "Summary", text: "Backend engineer." }] }] } },
  });
});
afterAll(() => prisma().$disconnect());

describe("preparing an application", () => {
  it("answers its form from the profile and one AI call, asks once what only the user knows, and changes nothing else", async () => {
    expect(await run()).toEqual({ applicationId: "acme", stage: "needs-you" });
    expect(calls).toEqual(["form_answers"]);
    expect(reviewDocuments).toHaveBeenCalledWith("acme", expect.objectContaining({ signal: expect.any(AbortSignal) }));

    const prepared = await loadPreparation("acme");
    expect(prepared?.formUrl).toMatch(/greenhouse\.io/);
    expect(prepared!.answers.map(({ ref, value, by, required }) => [ref.name, value, by, required])).toEqual([
      ["first_name", "Ada", "profile", true],
      ["email", "ada@example.com", "profile", true],
      ["phone", "+34 600 111 222", "profile", false],
      ["question_1", WHY, "ai", true],
      ["question_2", "", "profile", true],
    ]);
    const [asked] = await prisma().question.findMany();
    expect(asked).toMatchObject({ kind: "form", status: "open", applicationId: null, key: prepared!.answers[4].questionKey });
    // Asked of any company; a question about this one is this one's.
    expect(prepared!.answers[4].questionKey).toBe(formQuestionKey("How did you hear about this job?", []));
    expect(prepared!.answers[3].questionKey).toBe(formQuestionKey("Why do you want to join Acme?", [], "Acme"));

    // Neither sent nor approved, and nothing personal in clear.
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "acme" } })).toMatchObject({ status: "DRAFT", sentAt: null, awaitingReview: false });
    const dump = JSON.stringify(await prisma().preparation.findMany()) + JSON.stringify(await prisma().question.findMany()) + JSON.stringify(await prisma().job.findMany());
    for (const personal of ["ada@example.com", "600 111 222", "payment systems", "Ada"]) expect(dump).not.toContain(personal);
  });

  it("doesn't ask the AI again when nothing it answers from has changed", async () => {
    await run();
    await run();
    expect(calls).toEqual(["form_answers"]);
    await prisma().fact.create({ data: { applicationId: "acme", text: "I used Acme's API at my last job." } });
    await run();
    expect(calls).toEqual(["form_answers", "form_answers"]);
  });

  it("keeps the rest when a form can't be read or the AI fails, and says so", async () => {
    http.answer = { status: null, why: "unreachable" };
    expect(await run()).toEqual({ applicationId: "acme", stage: "ready" });
    expect(await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).toMatchObject({ formSource: "BROWSER", error: null });

    http.answer = { status: 200, json: GREENHOUSE };
    ai.provider = new MockProvider({ reply: () => Promise.reject(AiError.of("rate-limited")) });
    expect((await run()).stage).toBe("needs-you");
    const row = await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } });
    expect(row.error).toContain("limiting requests");
    expect((await loadPreparation("acme"))!.answers.find((answer) => answer.ref.name === "email")?.value).toBe("ada@example.com");

    vi.mocked(reviewDocuments).mockRejectedValueOnce(AiError.of("timeout"));
    ai.provider = new MockProvider({ reply: () => ({ answers: [] }) });
    await run();
    expect((await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).error).toContain("review");
  });

  it("leaves one sent or put away as it is", async () => {
    await prisma().application.update({ where: { id: "acme" }, data: { status: "SENT", sentAt: new Date() } });
    await run();
    expect(calls).toEqual([]);
    expect(reviewDocuments).not.toHaveBeenCalled();
    expect(await prisma().preparation.count()).toBe(0);
  });

  it("on its own, spends nothing on a posting that closed, or past the month's budget", async () => {
    open.state = "closed";
    expect(await run("acme", true)).toEqual({ applicationId: "acme", stage: "failed" });
    expect(calls).toEqual([]);
    expect(reviewDocuments).not.toHaveBeenCalled();
    open.state = "open";

    budget.ok = false;
    expect(await run("acme", true)).toEqual({ applicationId: "acme", stage: "failed" });
    await prisma().preparation.deleteMany();
    expect(await run("acme", true)).toEqual({ applicationId: "acme", stage: "queued" });
    expect((await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).error).toContain("budget");
    expect(calls).toEqual([]);
  });

  it("sends one notice for a batch, with no more than titles and companies", async () => {
    await prisma().job.create({ data: { id: "other", type: "prepare-application", status: "RUNNING", input: {} } });
    await run("acme", false, "job-1");
    expect(emit).not.toHaveBeenCalled();
    await prisma().job.update({ where: { id: "other" }, data: { status: "DONE" } });
    await run("acme", false, "job-2");
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith("queue.ready", { applications: [{ id: "acme", title: "Backend Engineer", company: "Acme", odds: null }], questions: 1 });
  });
});

describe("starting it", () => {
  it("by itself only when Settings say so and the budget has room; one at a time", async () => {
    expect(await startPreparing("acme", { auto: true })).toBeNull();
    await saveSettings({ prepareApplications: "auto" });
    budget.ok = false;
    expect(await startPreparing("acme", { auto: true })).toBeNull();
    expect(await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).toMatchObject({ stage: "queued", error: expect.stringContaining("budget") });

    budget.ok = true;
    expect(await resumeWaitingPreparations()).toBe(1);
    const [job] = await prisma().job.findMany();
    expect(job).toMatchObject({ type: "prepare-application", key: "ready:acme", applicationId: "acme", input: { applicationId: "acme", auto: true } });
    expect(await startPreparing("acme", { auto: false })).toBe(job.id);
    expect(await prisma().job.count()).toBe(1);
  });

  it("when the user asks, whatever the budget and Settings, but never for one sent", async () => {
    budget.ok = false;
    expect(await startPreparing("acme", { auto: false })).toEqual(expect.any(String));
    await prisma().application.update({ where: { id: "acme" }, data: { status: "SENT", sentAt: new Date() } });
    await prisma().job.deleteMany();
    expect(await startPreparing("acme", { auto: false })).toBeNull();
  });

  it("reviews the documents again, even unchanged, only when the user asks for it with Review it again", async () => {
    await startPreparing("acme", { auto: false });
    expect((await prisma().job.findFirstOrThrow({ where: { key: "ready:acme" } })).input).toEqual({ applicationId: "acme", auto: false });
    await prisma().job.deleteMany();
    await startPreparing("acme", { auto: false, review: true });
    const { input } = await prisma().job.findFirstOrThrow({ where: { key: "ready:acme" } });
    expect(input).toEqual({ applicationId: "acme", auto: false, review: true });
    await prepareApplicationJob.run(prepareApplicationJob.input.parse(input), context());
    expect(reviewDocuments).toHaveBeenLastCalledWith("acme", expect.objectContaining({ force: true }));
    await run();
    expect(reviewDocuments).toHaveBeenLastCalledWith("acme", expect.objectContaining({ force: false }));
  });

  it("puts back the ones a restart cut short, for the user to start again", async () => {
    await prisma().preparation.create({ data: { applicationId: "acme", stage: "preparing" } });
    expect(await resetInterruptedPreparations()).toBe(1);
    expect(await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).toMatchObject({ stage: "failed", error: expect.stringContaining("restarted") });
  });
});
