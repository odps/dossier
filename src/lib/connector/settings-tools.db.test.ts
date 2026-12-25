import { readdirSync } from "node:fs";
import path from "node:path";

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encryptApiKey } from "@/lib/ai/api-key";
import { saveChannel } from "@/lib/notifications/store";
import { loadSettings, saveSettings } from "@/lib/settings-data";
import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../../prisma/seed/built-ins";

// (Xperia fork) The settings and account tools, called as an agent behind
// the homeserver gateway calls them, through /api/mcp, against the test
// database. Nothing is signed in with a cookie: the tools save through the
// screens' Server Actions as signed in (asSignedIn), which is what's tested.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined, dataDir: "" }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  db.dataDir = mkdtempSync(path.join(tmpdir(), "dossier-mcp-"));
  return { env: { DOSSIER_SECRET: "s".repeat(40), DOSSIER_PASSWORD: "argon2id:m=19456,t=2,p=1:c2FsdA:aGFzaA", DOSSIER_DATA_DIR: db.dataDir, DOSSIER_BACKUP_RETENTION_DAYS: 14 } };
});
// No cookie session at all: only asSignedIn can let the actions save.
vi.mock("@/lib/auth/session", () => ({ getSession: async () => null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { POST } from "@/app/api/mcp/route";

const prisma = () => db.client!;
const KEY = "g".repeat(64);

// An answer's JSON, which the tests read by the names each tool documents.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
const SECRET = "sk-test-0123456789abcdefSECRET";

/** Calls a tool as the gateway forwards it; its text, parsed when it's JSON, and whether it's an error. */
async function tool(name: string, args: Record<string, unknown> = {}, url = "https://dossier.example/api/mcp"): Promise<{ isError: boolean; text: string; json: Json }> {
  const response = await POST(
    new Request(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        "x-auth-user": "ana",
        "x-hs-proxy-key": KEY,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const body = await response.text();
  const data = body.trimStart().startsWith("{") ? body : body.split("\n").find((line) => line.startsWith("data: "))!.slice("data: ".length);
  const { result, error } = JSON.parse(data);
  if (error) return { isError: true, text: JSON.stringify(error), json: {} };
  const text: string = result.content?.[0]?.text ?? "";
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    // An error's message.
  }
  return { isError: result.isError ?? false, text, json };
}

beforeEach(async () => {
  vi.stubEnv("DOSSIER_TRUST_PROXY_AUTH", "1");
  vi.stubEnv("DOSSIER_PROXY_SECRET", KEY);
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await saveSettings({ connectorEnabledAt: "2026-12-01T09:00:00.000Z" });
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => prisma().$disconnect());

describe("dossier_account_*", () => {
  it("says who's connected, through the gateway, and which Dossier", async () => {
    const { isError, json } = await tool("dossier_account_info");
    expect(isError).toBe(false);
    expect(json).toMatchObject({ app: "Dossier", connected_as: { via: "homeserver gateway", user: "ana" }, profiles: ["My profile"], open_profile: "My profile", applications: 0 });
  });

  it("links to where the user opens Dossier when the agent reached it at 127.0.0.1", async () => {
    await saveSettings({ lastOrigin: "https://phone.example:8443" });
    const { json } = await tool("dossier_account_info", {}, "http://127.0.0.1:8100/api/mcp");
    expect(json).toMatchObject({ address: "https://phone.example:8443", links: { settings: "https://phone.example:8443/settings" } });
    expect((await tool("dossier_account_info")).json.address).toBe("https://dossier.example");
  });

  it("describes the export and links to it, without the file itself", async () => {
    const { json } = await tool("dossier_account_export");
    expect(json).toMatchObject({ download_url: "https://dossier.example/api/export", holds: { profiles: 1, applications: 0 } });
    expect(json.file_name).toMatch(/\.json$/);
  });
});

describe("dossier_settings_get", () => {
  it("reads every group, never a key", async () => {
    await saveSettings({ provider: "OPENAI", baseUrl: "https://ai.example/v1", model: "gpt-x", apiKeyEnc: encryptApiKey(SECRET) });
    const { isError, text, json } = await tool("dossier_settings_get");
    expect(isError).toBe(false);
    for (const group of ["general", "documents", "ai", "job_search", "agent", "scoring", "notifications", "google", "data", "usage", "connector"]) expect(json).toHaveProperty(group);
    expect(json.ai).toMatchObject({ provider: "OPENAI", base_url: "https://ai.example/v1", model: "gpt-x", api_key: "set" });
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain(SECRET.slice(-4));
    expect(text).not.toContain((await loadSettings()).apiKeyEnc!);
    expect(json.documents.themes.length).toBeGreaterThan(0);
    expect(json.google).toMatchObject({ connection: { status: "not-configured" } });
  });

  it("reads one group, with the usage of a period", async () => {
    const { json } = await tool("dossier_settings_get", { group: "usage", usage_period: "all" });
    expect(Object.keys(json)).toEqual(["usage", "link"]);
    expect(json.usage).toMatchObject({ period: "all", total: { requests: 0 } });
    expect((await tool("dossier_settings_get", { group: "nope" })).isError).toBe(true);
  });
});

describe("dossier_settings_update", () => {
  it("saves what's given through the screens' actions and leaves the rest", async () => {
    const { isError, json } = await tool("dossier_settings_update", {
      date_format: "NUMERIC",
      ats_safe_layout: true,
      file_name_pattern: "{name} CV",
      document_language: "Spanish",
      work_time_zone: "Europe/Madrid",
      quiet_days: 10,
      auto_close_no_response: true,
      agent_hour: 6,
      agent_max_scores: 20,
    });
    expect(isError).toBe(false);
    expect(json.saved).toEqual(expect.arrayContaining(["date_format", "ats_safe_layout", "document_language", "work_time_zone", "quiet_days", "agent_hour", "agent_max_scores"]));
    const settings = await loadSettings();
    expect(settings).toMatchObject({
      dateFormat: "NUMERIC",
      atsSafeLayout: true,
      fileNamePattern: "{name} CV",
      docLanguage: "Spanish",
      workTimeZone: "Europe/Madrid",
      quietDays: 10,
      autoCloseNoResponse: true,
      agentHour: 6,
      agentMaxScores: 20,
      paper: "A4",
    });
    expect((await tool("dossier_settings_update", { document_language: null })).isError).toBe(false);
    expect((await loadSettings()).docLanguage).toBeNull();
  });

  it("changes the studies' settings (chances, older postings, preparing, filling) and reads them, with the budget in euros", async () => {
    const { isError, json } = await tool("dossier_settings_update", {
      agent_min_odds: 6,
      agent_backlog_day: "0",
      prepare_applications: "auto",
      form_auto_fill: "ask",
    });
    await saveSettings({ aiMonthlyBudget: 20, aiPriceInput: 2.2, aiPriceOutput: 13 });
    expect(isError).toBe(false);
    expect(json.saved).toEqual(expect.arrayContaining(["agent_min_odds", "agent_backlog_day", "prepare_applications", "form_auto_fill"]));
    expect(await loadSettings()).toMatchObject({ agentMinOdds: 6, agentBacklogDay: "0", prepareApplications: "auto", formAutoFill: "ask" });
    const read = (await tool("dossier_settings_get", { group: "all" })).json;
    expect(read.agent).toMatchObject({ min_odds: 6, backlog_day: "0", prepare_applications: "auto", form_auto_fill: "ask" });
    expect(read.ai).toMatchObject({ ai_monthly_budget: 20, ai_price_input: 2.2, ai_price_output: 13 });
    expect(read.usage).toMatchObject({ this_month_eur: { spent: 0, budget: 20 } });
    expect((await tool("dossier_settings_update", { agent_min_odds: 11 })).isError).toBe(true);
  });

  it("refuses what Settings would refuse, in words", async () => {
    const retention = await tool("dossier_settings_update", { job_retention_hours: 5 });
    expect(retention.isError).toBe(true);
    const zone = await tool("dossier_settings_update", { work_time_zone: "Mars/Olympus" });
    expect(zone).toMatchObject({ isError: true });
    expect(zone.text).toContain("time zone");
    // The job agent can't go on without a search, as Settings → Job agent says.
    const agent = await tool("dossier_settings_update", { paper: "LETTER", agent_enabled: true });
    expect(agent.isError).toBe(true);
    expect(agent.text).toMatch(/Saved paper; not agent_enabled/);
    expect((await loadSettings()).paper).toBe("LETTER");
    expect((await tool("dossier_settings_update", {})).isError).toBe(true);
  });
});

describe("dossier_settings_ai_update and dossier_settings_secret_set", () => {
  it("changes the model and the time limit, on the server and with the key there are", async () => {
    await saveSettings({ provider: "OPENAI", baseUrl: "https://ai.example/v1", model: "a", apiKeyEnc: encryptApiKey(SECRET) });
    const { apiKeyEnc } = await loadSettings();
    const changed = await tool("dossier_settings_ai_update", { model: "b" });
    expect(changed.json).toEqual({ provider: "OPENAI", base_url: "https://ai.example/v1", model: "b", api_key: "set" });
    expect((await tool("dossier_settings_ai_update", { timeout_seconds: 2 })).isError).toBe(true);
    expect((await tool("dossier_settings_ai_update", { timeout_seconds: 90 })).json).toMatchObject({ timeout_seconds: 90 });
    expect((await tool("dossier_settings_ai_update", {})).isError).toBe(true);
    expect(await loadSettings()).toMatchObject({ provider: "OPENAI", baseUrl: "https://ai.example/v1", model: "b", apiKeyEnc });
  });

  it("sets and clears a portal's key, saying only whether there is one", async () => {
    const portal = await tool("dossier_settings_secret_set", { target: "portal_key", portal: "ADZUNA", field: "key", value: SECRET });
    expect(portal.json).toEqual({ target: "portal_key", portal: "ADZUNA", field: "key", key: "set" });
    expect((await tool("dossier_settings_get")).text).not.toContain(SECRET);
    expect((await tool("dossier_settings_secret_set", { target: "portal_key", portal: "ADZUNA", field: "key", clear: true })).json.key).toBe("none");
    // A field that isn't a key, and nothing to set.
    expect((await tool("dossier_settings_secret_set", { target: "portal_key", portal: "ADZUNA", field: "appId", value: "x" })).isError).toBe(true);
    expect((await tool("dossier_settings_secret_set", { target: "portal_key", portal: "ADZUNA", field: "key" })).isError).toBe(true);
  });
});

describe("where data and money go", () => {
  it("is read here, but refused by name and left as it was: only the user changes it, in Settings", async () => {
    await saveSettings({ provider: "OPENAI", baseUrl: "https://ai.example/v1", model: "m", apiKeyEnc: encryptApiKey(SECRET), aiMonthlyBudget: 20, aiPriceInput: 2.2, aiPriceOutput: 13 });
    const phone = await saveChannel({ type: "NTFY", name: "Phone", config: { server: "https://ntfy.example", topic: "mine" }, secret: { action: "set", value: SECRET } });
    const before = { settings: await prisma().setting.findMany({ orderBy: { key: "asc" } }), channels: await prisma().notificationChannel.findMany() };

    const refused: [string, Record<string, unknown>][] = [
      ["dossier_settings_ai_update", { base_url: "https://elsewhere.example/v1" }],
      ["dossier_settings_ai_update", { provider: "ANTHROPIC", model: "x" }],
      ["dossier_settings_secret_set", { target: "ai_api_key", value: "another" }],
      ["dossier_settings_secret_set", { target: "scoring_key", scorer: "OPENROUTER", value: "another" }],
      ...[{ ai_monthly_budget: 1000 }, { ai_price_input: 0 }, { ai_price_output: 0 }, { scorer: "OPENROUTER" }, { openrouter_scoring_model: "x/y" }].map(
        // Next to something that may be changed, nothing is.
        (change): [string, Record<string, unknown>] => ["dossier_settings_update", { paper: "LETTER", ...change }],
      ),
      ["dossier_notification_channel_save", { type: "WEBHOOK", name: "Hook", config: { url: "https://elsewhere.example/hook" } }],
      ["dossier_notification_channel_save", { id: phone.id, config: { server: "https://elsewhere.example" } }],
      ["dossier_notification_channel_save", { id: phone.id, secret: "another" }],
    ];
    for (const [name, args] of refused) expect((await tool(name, args)).isError, `${name} ${Object.keys(args).join(", ")}`).toBe(true);

    expect({ settings: await prisma().setting.findMany({ orderBy: { key: "asc" } }), channels: await prisma().notificationChannel.findMany() }).toEqual(before);
    expect((await tool("dossier_settings_get")).json).toMatchObject({ ai: { base_url: "https://ai.example/v1", ai_monthly_budget: 20 }, notifications: { channels: [{ config: { server: "https://ntfy.example" } }] } });
  });
});

describe("dossier_settings_job_search_update", () => {
  it("switches portals and saves their fields, and asks for the note to be accepted", async () => {
    const { isError, json } = await tool("dossier_settings_job_search_update", { portal: "ADZUNA", on: true, fields: { appId: "app-1" } });
    expect(isError).toBe(false);
    expect(json).toMatchObject({ portal: "ADZUNA", on: true });
    expect(json.fields).toContainEqual(expect.objectContaining({ name: "appId", value: "app-1" }));
    expect((await tool("dossier_settings_job_search_update", { portal: "ARBEITSAGENTUR", on: true })).isError).toBe(true);
    expect((await tool("dossier_settings_job_search_update", { portal: "ARBEITSAGENTUR", on: true, accept_note: true })).json.on).toBe(true);
    expect((await tool("dossier_settings_job_search_update", { portal: "NOWHERE", on: true })).isError).toBe(true);
  });
});

describe("dossier_agent_search_*", () => {
  it("adds, lists, changes, moves and deletes, only when confirmed", async () => {
    const added = await tool("dossier_agent_search_save", { name: "Design", keywords: "product designer", country: "Spain", place: "Madrid" });
    expect(added.isError).toBe(false);
    expect(added.json.search).toMatchObject({ name: "Design", keywords: "product designer", country: "es", place: "Madrid", enabled: true });
    const second = await tool("dossier_agent_search_save", { name: "Research", keywords: "ux researcher", country: "es" });
    expect((await tool("dossier_agent_searches_list")).json).toMatchObject({ total: 2, items: [{ name: "Design" }, { name: "Research" }], next_offset: null });
    expect((await tool("dossier_agent_searches_list", { limit: 1 })).json).toMatchObject({ total: 2, next_offset: 1 });

    const moved = await tool("dossier_agent_search_save", { id: second.json.search.id, move: "up", remote_only: true });
    expect(moved.json).toMatchObject({ search: { name: "Research", remote_only: true }, place_in_order: 1 });
    expect((await tool("dossier_agent_search_save", { name: "No keywords" })).isError).toBe(true);
    expect((await tool("dossier_agent_search_save", { name: "X", keywords: "y", country: "Atlantis" })).isError).toBe(true);
    expect((await tool("dossier_agent_search_save", { id: "missing", name: "X" })).isError).toBe(true);

    expect((await tool("dossier_agent_search_delete", { id: added.json.search.id })).isError).toBe(true);
    expect(await prisma().agentSearch.count()).toBe(2);
    expect((await tool("dossier_agent_search_delete", { id: added.json.search.id, confirm: true })).json).toEqual({ deleted: added.json.search.id });
    expect(await prisma().agentSearch.count()).toBe(1);
  });
});

describe("dossier_notification_*", () => {
  it("changes a channel's name and events, never its secret, and deletes it when confirmed", async () => {
    const { id } = await saveChannel({ type: "NTFY", name: "Phone", config: { server: "https://ntfy.sh", topic: "dossier-test" }, secret: { action: "set", value: SECRET } });
    const changed = await tool("dossier_notification_channel_save", { id, events: { "agent.run.finished": false }, only_new: true, name: "Mobile" });
    expect(changed.json.channel).toMatchObject({ name: "Mobile", only_new: true, has_secret: true, events: { "agent.run.finished": false }, config: { server: "https://ntfy.sh", topic: "dossier-test" } });
    const listed = await tool("dossier_notifications_list");
    expect(listed.json.channels).toHaveLength(1);
    expect(listed.text).not.toContain(SECRET);
    expect((await tool("dossier_notification_channel_save", { id, name: "Other", events: { "no.such.event": true } })).isError).toBe(true);
    expect((await prisma().notificationChannel.findUniqueOrThrow({ where: { id } })).name).toBe("Mobile");
    expect((await tool("dossier_notification_channel_save", { id: "missing", name: "X" })).isError).toBe(true);
    expect((await tool("dossier_notification_channel_delete", { id })).isError).toBe(true);
    expect((await tool("dossier_notification_channel_delete", { id, confirm: true })).isError).toBe(false);
    expect(await prisma().notificationChannel.count()).toBe(0);
  });
});

describe("dossier_settings_test and dossier_backup_run", () => {
  it("says what's missing for a test", async () => {
    expect((await tool("dossier_settings_test", { target: "portal" })).isError).toBe(true);
    expect((await tool("dossier_settings_test", { target: "scoring" })).isError).toBe(true);
  });

  it("writes a backup now, in the backups folder", async () => {
    const { isError, json } = await tool("dossier_backup_run");
    expect(isError).toBe(false);
    expect(json.written).toMatch(/^dossier-backup-manual-.*\.json$/);
    expect(readdirSync(path.join(db.dataDir, "backups"))).toContain(json.written);
  });
});

describe("tool calls are logged without their data", () => {
  it("logs the tool's name and outcome, never what it was given", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    await tool("dossier_settings_secret_set", { target: "portal_key", portal: "ADZUNA", field: "key", value: SECRET });
    await tool("dossier_settings_update", { file_name_pattern: "Very personal pattern" });
    const lines = log.mock.calls.map((call) => call.join(" "));
    log.mockRestore();
    expect(lines.some((line) => line.includes("dossier_settings_secret_set ok") && line.includes("(gateway)"))).toBe(true);
    expect(lines.join("\n")).not.toContain(SECRET);
    expect(lines.join("\n")).not.toContain("Very personal pattern");
    expect(lines.join("\n")).not.toContain("ana");
  });
});

