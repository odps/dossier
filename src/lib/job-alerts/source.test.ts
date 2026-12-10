import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_QUERY, type SearchQuery } from "@/lib/job-search/search";
import { applicationSent, indeedAlert, linkedinAlert } from "@/test/job-alert-fixtures";

// The job alert emails as a portal (Xperia fork): read from the user's own
// Gmail with the read access the inbox already has, only from the portals'
// addresses, and matched like a feed.

const google = vi.hoisted(() => ({
  googleConnection: vi.fn(),
  searchMessages: vi.fn(),
  getMessage: vi.fn(),
}));
vi.mock("@/lib/google/account", () => ({ googleConnection: google.googleConnection }));
vi.mock("@/lib/google/gmail", () => ({ searchMessages: google.searchMessages, getMessage: google.getMessage }));
vi.mock("@/lib/posting-fetch", () => ({ fetchPosting: vi.fn(), guardedLookup: vi.fn() }));

const { alertQuery, emailAlertsAdapter } = await import("./source");
const { JobSearchError } = await import("@/lib/job-search/errors");

const connected = { status: "connected", email: "pat@example.com", canSend: false, canRead: true, canUseCalendar: false, lastSyncAt: null, syncProblem: null, signInProblem: null };
const mail = (id: string, alert: { from: string; subject: string; html: string }, date = "2026-12-09T07:00:00Z") => ({
  id,
  threadId: id,
  labels: ["INBOX"],
  to: "pat@example.com",
  messageId: "",
  references: "",
  date: new Date(date),
  text: "",
  ...alert,
});
const now = new Date("2026-12-10T12:00:00Z");
const query: SearchQuery = { ...EMPTY_QUERY, keywords: "java", place: "Valencia", country: "es", postedWithin: "week" };

beforeEach(() => {
  vi.resetAllMocks();
  google.googleConnection.mockResolvedValue(connected);
});

describe("job alert emails", () => {
  it("searches Gmail only for the portals' alerts, as far back as the search asks", async () => {
    google.searchMessages.mockResolvedValue(["m1", "m2", "m3"]);
    google.getMessage.mockImplementation(async (id: string) => (id === "m1" ? mail("m1", indeedAlert) : id === "m2" ? mail("m2", linkedinAlert) : mail("m3", applicationSent)));
    const page = await emailAlertsAdapter.search(query, {}, null, { now });
    expect(google.searchMessages).toHaveBeenCalledWith(expect.stringMatching(/^from:\(jobalerts-noreply@linkedin\.com OR .*tecnoempleo\.com.*\) newer_than:7d -in:chats$/), expect.objectContaining({ max: 60 }));
    // "java" in Valencia: both of Indeed's (Paterna is in Valencia province); none of LinkedIn's, and nothing from mail that isn't an alert.
    expect(page.postings).toEqual([
      {
        source: "EMAIL_ALERTS",
        externalId: "indeed:0123456789abcdef",
        title: "Desarrollador Java",
        company: "Naranjo Software",
        place: "Paterna, Valencia provincia",
        remote: null,
        salary: "",
        postedAt: "2026-12-09T07:00:00.000Z",
        url: "https://es.indeed.com/viewjob?jk=0123456789abcdef",
        via: "Indeed",
        description: "Desde 32.000 € al año",
        complete: false,
      },
      expect.objectContaining({ title: "Programador/a Java Junior", via: "Indeed" }),
    ]);
    expect(page.next).toBeNull();
  });

  it("parses an email once, and reads two weeks back when the search doesn't say", async () => {
    google.searchMessages.mockResolvedValue(["m4"]);
    google.getMessage.mockResolvedValue(mail("m4", linkedinAlert));
    const remote = { ...query, keywords: "backend", place: "", postedWithin: "any" as const };
    const first = await emailAlertsAdapter.search(remote, {}, null, { now });
    expect(first.postings).toEqual([expect.objectContaining({ externalId: "linkedin:4012345679", remote: true, url: "https://www.linkedin.com/jobs/view/4012345679/" })]);
    expect(google.searchMessages).toHaveBeenCalledWith(expect.stringContaining("newer_than:14d"), expect.anything());
    // The same email in the next search isn't asked of Gmail again.
    expect((await emailAlertsAdapter.search(remote, {}, null, { now })).postings).toEqual(first.postings);
    expect(google.getMessage).toHaveBeenCalledTimes(1);
  });

  it("says how to set it up while Gmail can't be read, and reads nothing", async () => {
    google.googleConnection.mockResolvedValue({ status: "disconnected" });
    const error = await emailAlertsAdapter.search(query, {}, null).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(JobSearchError);
    expect((error as InstanceType<typeof JobSearchError>).message).toContain("Settings → Google");
    google.googleConnection.mockResolvedValue({ ...connected, canRead: false });
    await expect(emailAlertsAdapter.test({})).rejects.toBeInstanceOf(JobSearchError);
    expect(google.searchMessages).not.toHaveBeenCalled();
  });

  it("never reads a portal's page for a posting's details", async () => {
    expect(await emailAlertsAdapter.details({ description: "" } as never, {})).toBeNull();
    expect(alertQuery(3)).toContain("newer_than:3d");
  });
});
