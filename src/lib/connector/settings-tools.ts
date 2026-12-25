import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { Creativity, DateFormat, PaperSize, Tone } from "@/generated/prisma/enums";
import { rememberAutoClose, rememberQuietDays } from "@/app/(app)/actions";
import { deleteRecurringSearch, moveRecurringSearch, saveAgentSettings, saveRecurringSearch } from "@/app/(app)/agent/actions";
import {
  addDocumentLanguage,
  listAiModels,
  saveAiProvider,
  saveAiTimeout,
  savePortalField,
  savePortalKey,
  setPortalOn,
  testAiConnection,
  testPortal,
  testScoringModel,
  updateSettings,
} from "@/app/(app)/settings/actions";
import {
  deleteNotificationChannel,
  resumeNotificationChannel,
  saveNotificationChannel,
  setNotificationEvent,
  setNotificationOnlyNew,
  testNotificationChannel,
} from "@/app/(app)/settings/notifications-actions";
import { listAgentSearches } from "@/lib/agent/searches";
import { automaticAiBudget } from "@/lib/ai/budget";
import { loadAiSettingsView, isAiUsable } from "@/lib/ai/config";
import { AI_TIMEOUT_LIMITS } from "@/lib/ai/provider-options";
import { lastNightlyBackup } from "@/lib/backup-schedule";
import { listBackups, writeBackup } from "@/lib/backups";
import { DASHBOARD_PERIODS, type DashboardPeriod } from "@/lib/dashboard";
import { env } from "@/lib/env";
import { saveGoogleSettings } from "@/lib/google/actions";
import { countryCodeFor } from "@/lib/job-search/countries";
import { jobSearchView, loadJobSearchConfig } from "@/lib/job-search/config";
import { EXPERIENCE_LEVELS, POSTED_WITHIN, RADII_KM, SEARCH_SORTS, type ExperienceLevel, type PostedWithin, type SearchQuery } from "@/lib/job-search/search";
import { EVENT_NAMES, EVENTS } from "@/lib/notifications/events";
import { listChannels, listDeliveries } from "@/lib/notifications/store";
import { COVERS } from "@/lib/posting-coverage";
import { prisma } from "@/lib/prisma";
import { listProfiles, loadProfileSettings } from "@/lib/profiles";
import { loadScoringConfig, scoringView } from "@/lib/scoring/config";
import { SCORER_INFO, SCORERS } from "@/lib/scoring/scorers";
import { agentCoversOf, ARCHIVE_DAYS, DATE_FORMATS, DOCUMENTS_TO_WRITE, JOB_RETENTION_OPTIONS } from "@/lib/settings";
import { loadSettings } from "@/lib/settings-data";
import { googleClientView, googleView, whenRan } from "@/lib/settings-views";
import { loadThemes } from "@/lib/theme-data";
import { atsRating } from "@/lib/themes";
import { lastKnownTimeZone, serverTimeZone } from "@/lib/time-zone";
import { loadUsage } from "@/lib/usage-data";
import { usagePingChoice } from "@/lib/usage-ping";

import { chooseProfile, confirm, given, page, paging, tool, ToolError, via, type SuiteContext } from "./suite";

// (Xperia fork) Settings for an outside agent: read every group the
// Settings screen has, change them through its own actions, and keep the
// secrets one-way: a key can be set or removed, never read. The Google
// account is only shown, and nothing here sends a message but the
// notification test the user asks for.
//
// What decides where data and money go isn't here at all: the AI provider's
// server and key, which model scores (each is another company), where a
// notification channel sends, and the AI budget with its prices. An agent
// reads postings anyone can write, so a posting that talks it round could
// otherwise send the profile elsewhere for good. The user changes those in
// Settings; the tools read them, and refuse them by name (strictObject).

const GROUPS = ["all", "general", "documents", "ai", "job_search", "agent", "scoring", "notifications", "google", "data", "usage", "connector"] as const;
type Group = (typeof GROUPS)[number];
const PERIODS = DASHBOARD_PERIODS.map((period) => period.value) as [DashboardPeriod, ...DashboardPeriod[]];

/** One settings group as the agent reads it: values in the inputs' names, and never a secret. */
async function settingsGroup(group: Exclude<Group, "all">, period: DashboardPeriod) {
  const settings = await loadSettings();
  switch (group) {
    case "general":
      return {
        date_format: settings.dateFormat,
        date_formats: Object.fromEntries(DATE_FORMATS.map((format) => [format.value, format.label])),
        paper: settings.paper,
        document_language: settings.docLanguage,
        time_zone: { work_time_zone: settings.workTimeZone, in_effect: await lastKnownTimeZone(), browser: settings.browserTimeZone, server: serverTimeZone() },
        update_check: settings.updateCheck,
        quiet_days: settings.quietDays,
        auto_close_no_response: settings.autoCloseNoResponse,
        usage_ping: usagePingChoice(settings).choice,
      };
    case "documents": {
      const [themes, profiles] = await Promise.all([loadThemes(), listProfiles()]);
      return {
        paper: settings.paper,
        date_format: settings.dateFormat,
        default_tone: settings.defaultTone,
        document_language: settings.docLanguage,
        custom_languages: settings.customLanguages,
        file_name_pattern: settings.fileNamePattern,
        include_references: settings.includeRefs,
        ats_safe_layout: settings.atsSafeLayout,
        documents_to_write: settings.documentsToWrite,
        themes: themes.map((theme) => ({ id: theme.id, name: theme.name, built_in: theme.builtIn, layout: theme.layout, ats: atsRating(theme, settings.atsSafeLayout) })),
        base_resume_theme: Object.fromEntries(await Promise.all(profiles.map(async (profile) => [profile.name, (await loadProfileSettings(profile.id)).baseThemeId]))),
      };
    }
    case "ai": {
      // What the AI section shows, but not the key's last characters: an agent has no use for them.
      const view = await loadAiSettingsView();
      return {
        provider: view.provider,
        base_url: view.baseUrl,
        model: view.model,
        api_key: view.keyState,
        timeout_seconds: view.timeoutSeconds,
        env_timeout_seconds: view.envTimeoutSeconds,
        last_test: view.test,
        ready: await isAiUsable(),
        creativity: settings.creativity,
        strict: settings.strict,
        show_diff: settings.showDiff,
        daily_note_ai: settings.dailyNoteAi,
        // (Xperia fork) In euros.
        ai_monthly_budget: settings.aiMonthlyBudget,
        ai_price_input: settings.aiPriceInput,
        ai_price_output: settings.aiPriceOutput,
        study_language: settings.studyLanguage,
      };
    }
    case "job_search": {
      const view = jobSearchView(await loadJobSearchConfig());
      return {
        archive_after_days: settings.archiveAfterDays,
        portals: view.portals.map((portal) => ({
          id: portal.id,
          name: portal.name,
          on: portal.on,
          tag: portal.tag,
          countries: portal.countries,
          added_by_user: portal.installed !== null,
          note_to_accept: portal.consent,
          accepted_at: portal.acceptedAt,
          withdrawn: portal.withdrawal,
          fields: portal.fields.map((field) =>
            field.type === "secret" ? { name: field.name, label: field.label, type: field.type, key: field.keyState } : field,
          ),
        })),
      };
    }
    case "agent": {
      const [searches, timeZone] = await Promise.all([listAgentSearches(), lastKnownTimeZone()]);
      return {
        enabled: settings.agentEnabled,
        hour: settings.agentHour,
        time_zone: timeZone,
        covers: agentCoversOf(settings),
        max_scores: settings.agentMaxScores,
        max_drafts: settings.agentMaxDrafts,
        auto_draft: settings.agentAutoDraft,
        min_odds: settings.agentMinOdds,
        backlog_day: settings.agentBacklogDay,
        prepare_applications: settings.prepareApplications,
        form_auto_fill: settings.formAutoFill,
        searches: searches.length,
        last_runs: settings.agentRuns.slice(0, 3).map((run) => ({ at: run.at, manual: run.manual, message: run.message })),
      };
    }
    case "scoring": {
      const view = scoringView(await loadScoringConfig());
      return {
        scorer: view.scorer,
        scorers: Object.fromEntries(SCORERS.map((scorer) => [scorer, { name: SCORER_INFO[scorer].name, key: SCORER_INFO[scorer].key ? (view.keys[scorer] ?? "none") : "not needed" }])),
        openrouter_scoring_model: view.openrouterModel,
      };
    }
    case "notifications": {
      const [channels, log] = await Promise.all([listChannels(), listDeliveries()]);
      return {
        channels: channels.map(channelView),
        recent_deliveries: log.slice(0, 10),
        events: Object.fromEntries(EVENT_NAMES.map((name) => [name, EVENTS[name].label])),
      };
    }
    case "google": {
      const [connection, client] = await Promise.all([googleView(), googleClientView()]);
      return {
        connection,
        oauth_client: { id_state: client.idState, secret_state: client.secretState },
        gmail_read: settings.gmailRead,
        gmail_scope: settings.gmailScope,
        gmail_interval_minutes: settings.gmailInterval,
        calendar_availability: settings.calendarAvailability,
        calendar_events: settings.calendarEvents,
        work_days: settings.workDays,
        work_start: settings.workStart,
        work_end: settings.workEnd,
        note: "Read-only here: connect, disconnect and change Google in Dossier's Settings → Google.",
      };
    }
    case "data": {
      const [backups, last] = await Promise.all([listBackups(), lastNightlyBackup()]);
      return {
        nightly_backup: settings.nightlyBackup,
        last_nightly_backup: whenRan(last),
        backup_problem: settings.backupProblem,
        backups_kept_days: env.DOSSIER_BACKUP_RETENTION_DAYS,
        backups: backups.slice(0, 10).map((backup) => ({ name: backup.name, written: backup.modified.toISOString() })),
        job_retention_hours: settings.jobRetentionHours,
        job_retention_options: JOB_RETENTION_OPTIONS.map((option) => option.hours),
        archive_after_days: settings.archiveAfterDays,
      };
    }
    case "usage": {
      const [{ figures, countingSince }, budget] = await Promise.all([loadUsage(period), automaticAiBudget("prepare")]);
      return {
        period,
        counting_since: countingSince?.toISOString() ?? null,
        by_task: figures.rows.map((row) => ({ task: row.task, label: row.label, requests: row.requests, input_tokens: row.input.tokens, output_tokens: row.output.tokens, total_tokens: row.total })),
        total: { requests: figures.total.requests, input_tokens: figures.total.input.tokens, output_tokens: figures.total.output.tokens, total_tokens: figures.total.total },
        this_month_eur: { spent: Math.round(budget.spent * 100) / 100, budget: budget.limit },
        note: "Dossier counts tokens as each server reports them. this_month_eur estimates the month's cost with the prices in the ai group (euros per million tokens), all AI use counted; past the budget Dossier does no AI work on its own.",
      };
    }
    case "connector":
      return { on: settings.connectorEnabledAt !== null, since: settings.connectorEnabledAt, other_apps: settings.connectorRedirects.length };
  }
}

/** A notification channel without its secret: only whether it has one. */
const channelView = (channel: Awaited<ReturnType<typeof listChannels>>[number]) => ({
  id: channel.id,
  type: channel.type,
  name: channel.name,
  config: channel.config,
  summary: channel.summary,
  events: channel.events,
  only_new: channel.onlyNew,
  has_secret: channel.hasSecret,
  paused_at: channel.pausedAt,
  failures_in_a_row: channel.failuresInARow,
  warning: channel.warning,
});

const POSTED = POSTED_WITHIN.map((option) => option.value) as [PostedWithin, ...PostedWithin[]];
const EXPERIENCE = EXPERIENCE_LEVELS.map((option) => option.value) as [ExperienceLevel, ...ExperienceLevel[]];

/** An agent search in the inputs' names. */
const searchView = (search: Awaited<ReturnType<typeof listAgentSearches>>[number], profiles: { id: string; name: string }[]) => ({
  id: search.id,
  name: search.name,
  enabled: search.enabled,
  keywords: search.query.keywords,
  place: search.query.place,
  country: search.query.country,
  radius_km: search.query.radiusKm,
  remote_only: search.query.remoteOnly,
  posted_within: search.query.postedWithin,
  experience: search.query.experience ?? "any",
  experience_to: search.query.experienceTo ?? null,
  sort: search.query.sort ?? null,
  profile: profiles.find((profile) => profile.id === search.profileId)?.name ?? null,
  all_profiles: search.allProfiles,
});

const secretChange = (value: string | undefined, clear: boolean | undefined) => {
  if (clear) return { action: "clear" as const };
  if (value) return { action: "set" as const, value };
  throw new ToolError("Give value to set it, or clear: true to remove it.");
};

export function registerSettingsTools(server: McpServer, { linkTo }: SuiteContext): void {
  server.registerTool(
    "dossier_settings_get",
    {
      title: "Read the settings",
      description:
        "Dossier's settings by group, as Settings shows them: general (date format, paper, language, time zone), documents (tone, file-name pattern, ATS-safe layout, themes), " +
        "ai (provider, model, effort, monthly budget in euros), job_search (portals and their fields), agent (job agent schedule, preparing applications), scoring, notifications, google (Gmail link, read-only), data (backups), usage (AI tokens and this month's cost) and connector. " +
        "Never returns a key, password or token: only whether one is set ('set', 'env', 'none' or 'unreadable').",
      inputSchema: z.object({
        group: z.enum(GROUPS).default("all"),
        usage_period: z.enum(PERIODS).default("30d").describe("For the usage group: 30d, 90d or all"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ group, usage_period }) =>
      tool("dossier_settings_get", async () => {
        if (group !== "all") return { [group]: await settingsGroup(group, usage_period), link: linkTo("/settings") };
        const groups = GROUPS.filter((entry): entry is Exclude<Group, "all"> => entry !== "all");
        return { ...Object.fromEntries(await Promise.all(groups.map(async (entry) => [entry, await settingsGroup(entry, usage_period)]))), link: linkTo("/settings") };
      }),
  );

  server.registerTool(
    "dossier_settings_update",
    {
      title: "Change settings",
      description:
        "Changes the settings given and leaves the rest: documents and locale, AI behaviour, backups and data, the dashboard's reminders, the job agent's schedule and preparing applications. " +
        "Each is saved as Settings saves it; if one is refused, the ones before it stay saved and the answer says which. " +
        "AI model: dossier_settings_ai_update. The AI server, the monthly budget and its prices, and the scoring model can only be changed by the user, in Dossier's Settings.",
      inputSchema: z.strictObject({
        date_format: z.enum(DateFormat).optional().describe("DAY_MONTH_YEAR (27 September 2026), MONTH_DAY_YEAR (September 27, 2026) or NUMERIC (27-09-2026)"),
        paper: z.enum(PaperSize).optional(),
        document_language: z.string().trim().min(1).max(60).nullable().optional().describe("The language documents are written in, e.g. 'Spanish' (added to the list if new); null for the posting's language"),
        work_time_zone: z.string().max(100).optional().describe("IANA time zone such as 'Europe/Madrid' for free slots and interviews; '' for the browser's"),
        default_tone: z.enum(Tone).optional().describe("The cover letters' tone"),
        file_name_pattern: z.string().max(200).optional().describe("Downloaded files' names, with {name}, {company}, {role}, {doc} and {date}"),
        include_references: z.boolean().optional(),
        ats_safe_layout: z.boolean().optional().describe("Every resume in one column, as job portals read best"),
        documents_to_write: z.enum(DOCUMENTS_TO_WRITE).optional().describe("What New application writes: both, resume or letter"),
        creativity: z.enum(Creativity).optional().describe("How freely the AI writes (its effort and temperature)"),
        strict: z.boolean().optional().describe("Never invent experience: flag what the profile doesn't back"),
        show_diff: z.boolean().optional(),
        daily_note_ai: z.boolean().optional().describe("The dashboard's daily note written by the AI"),
        nightly_backup: z.boolean().optional(),
        job_retention_hours: z.number().int().optional().describe(`How long finished AI tasks' data is kept: ${JOB_RETENTION_OPTIONS.map((option) => option.hours).join(", ")} hours`),
        archive_after_days: z.number().int().optional().describe(`Days before an untouched posting moves to the Archive: ${ARCHIVE_DAYS.join(", ")}`),
        update_check: z.boolean().optional(),
        quiet_days: z.number().int().min(1).max(60).optional().describe("Days without news before Needs you suggests a follow-up"),
        auto_close_no_response: z.boolean().optional(),
        agent_enabled: z.boolean().optional().describe("The job agent's daily run"),
        agent_hour: z.number().int().min(0).max(23).optional().describe("The hour it runs, in the user's time zone"),
        agent_covers: z.enum(COVERS).optional().describe("How much of a posting's requirements the profile must cover to queue it"),
        agent_max_scores: z.number().int().min(1).max(30).optional(),
        agent_max_drafts: z.number().int().min(0).max(10).optional(),
        agent_auto_draft: z.boolean().optional().describe("Prepare drafts for the best postings on its own (never sends anything)"),
        agent_min_odds: z.number().int().min(1).max(10).optional().describe("The lowest real chances, 1 to 10, for a posting to wait in the agent's queue"),
        agent_backlog_day: z.enum(["off", "0", "1", "2", "3", "4", "5", "6"]).optional().describe("The day (0 Sunday … 6 Saturday) whose run also looks for older postings still open, or off"),
        prepare_applications: z.enum(["auto", "ask"]).optional().describe("auto: a written application is made ready to validate on its own (review, form answers); ask: only when the user asks"),
        form_auto_fill: z.enum(["approved", "ask"]).optional().describe("approved: a form opened from Ready to validate fills without another click (never submitted); ask: always a click"),
        study_language: z.string().trim().min(1).max(60).optional().describe("The language of what Dossier writes for the user: verdicts, doubts, hard questions"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      tool("dossier_settings_update", async () => {
        const steps: { fields: string[]; run: () => Promise<unknown> }[] = [];
        // The plain choices and switches, by input name and setting, saved together as Settings saves each.
        const plainKeys = {
          date_format: "dateFormat",
          paper: "paper",
          default_tone: "defaultTone",
          file_name_pattern: "fileNamePattern",
          include_references: "includeRefs",
          ats_safe_layout: "atsSafeLayout",
          documents_to_write: "documentsToWrite",
          creativity: "creativity",
          strict: "strict",
          show_diff: "showDiff",
          daily_note_ai: "dailyNoteAi",
          nightly_backup: "nightlyBackup",
          job_retention_hours: "jobRetentionHours",
          archive_after_days: "archiveAfterDays",
          update_check: "updateCheck",
          form_auto_fill: "formAutoFill",
          study_language: "studyLanguage",
        } as const;
        const plainGiven = (Object.keys(plainKeys) as (keyof typeof plainKeys)[]).filter((key) => input[key] !== undefined);
        const plain: Record<string, unknown> = Object.fromEntries(plainGiven.map((key) => [plainKeys[key], input[key]]));
        if (input.document_language === null) {
          plain.docLanguage = null;
          plainGiven.push("document_language" as never);
        }
        if (plainGiven.length > 0) steps.push({ fields: plainGiven, run: () => via(updateSettings(plain as Parameters<typeof updateSettings>[0])) });
        if (typeof input.document_language === "string") {
          const language = input.document_language;
          steps.push({ fields: ["document_language"], run: () => via(addDocumentLanguage({ name: language })) });
        }
        if (input.work_time_zone !== undefined) steps.push({ fields: ["work_time_zone"], run: () => via(saveGoogleSettings({ workTimeZone: input.work_time_zone })) });
        if (input.quiet_days !== undefined) steps.push({ fields: ["quiet_days"], run: () => via(rememberQuietDays({ days: input.quiet_days! })) });
        if (input.auto_close_no_response !== undefined) steps.push({ fields: ["auto_close_no_response"], run: () => via(rememberAutoClose({ on: input.auto_close_no_response! })) });
        const agent = given({
          enabled: input.agent_enabled,
          hour: input.agent_hour,
          covers: input.agent_covers,
          maxScores: input.agent_max_scores,
          maxDrafts: input.agent_max_drafts,
          autoDraft: input.agent_auto_draft,
          minOdds: input.agent_min_odds,
          backlogDay: input.agent_backlog_day,
          prepareApplications: input.prepare_applications,
        });
        const agentFields = ["agent_enabled", "agent_hour", "agent_covers", "agent_max_scores", "agent_max_drafts", "agent_auto_draft", "agent_min_odds", "agent_backlog_day", "prepare_applications"] as const;
        if (Object.keys(agent).length > 0) steps.push({ fields: agentFields.filter((key) => input[key] !== undefined), run: () => via(saveAgentSettings(agent)) });
        if (steps.length === 0) throw new ToolError("Nothing to change: give at least one setting.");

        const saved: string[] = [];
        for (const step of steps) {
          try {
            await step.run();
          } catch (error) {
            if (error instanceof ToolError && saved.length > 0) throw new ToolError(`Saved ${saved.join(", ")}; not ${step.fields.join(", ")}: ${error.message}`);
            throw error;
          }
          saved.push(...step.fields);
        }
        return { saved };
      }),
  );

  server.registerTool(
    "dossier_settings_ai_update",
    {
      title: "Change the AI model",
      description:
        "Changes which model Dossier's own AI uses, on the server it has already, and how long one request may take. " +
        "The provider, the server's address and the API key can only be changed by the user, in Dossier's Settings → AI provider. " +
        "Writing style and effort are creativity and strict in dossier_settings_update.",
      inputSchema: z.strictObject({
        model: z.string().max(200).optional().describe("The model's name, as dossier_settings_test target ai_models lists them"),
        timeout_seconds: z.number().int().min(AI_TIMEOUT_LIMITS.min).max(AI_TIMEOUT_LIMITS.max).nullable().optional().describe("null for the default"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      tool("dossier_settings_ai_update", async () => {
        let result: Record<string, unknown> = {};
        if (input.model !== undefined) {
          const current = await loadAiSettingsView();
          const saved = await via(saveAiProvider({ provider: current.provider, baseUrl: current.baseUrl, model: input.model }));
          result = { api_key: saved.keyState };
        }
        if (input.timeout_seconds !== undefined) result.timeout_seconds = (await via(saveAiTimeout({ seconds: input.timeout_seconds }))).seconds;
        if (Object.keys(result).length === 0) throw new ToolError("Nothing to change: give model or timeout_seconds.");
        const view = await loadAiSettingsView();
        return { provider: view.provider, base_url: view.baseUrl, model: view.model, ...result };
      }),
  );

  server.registerTool(
    "dossier_settings_secret_set",
    {
      title: "Set or remove a job portal's key",
      description:
        "Write-only: saves a job portal's key, encrypted, as Settings' masked key fields do, or removes it (clear: true). A key is never returned, by this tool or any other; the answer only says whether one is set. " +
        "portal and field name a secret field from dossier_settings_get group job_search. The AI provider's key and the scoring models' can only be changed by the user, in Dossier's Settings. " +
        "Only pass a key the user gave for this.",
      inputSchema: z.strictObject({
        target: z.literal("portal_key"),
        portal: z.string().max(40),
        field: z.string().max(40),
        value: z.string().trim().min(1).max(1000).optional().describe("The key; never echoed back"),
        clear: z.literal(true).optional().describe("Removes the saved key instead"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ target, portal, field, value, clear }) =>
      tool("dossier_settings_secret_set", async () => {
        const change = secretChange(value, clear);
        const view = await via(savePortalKey({ portal, field, change }));
        const saved = view.portals.find((entry) => entry.id === portal)?.fields.find((entry) => entry.name === field);
        return { target, portal, field, key: saved && "keyState" in saved ? saved.keyState : null };
      }),
  );

  server.registerTool(
    "dossier_settings_test",
    {
      title: "Test a connection",
      description:
        "Tests what Settings' Test connection buttons test: ai (a short prompt to the AI model, which costs a few tokens), ai_models (the models the AI server offers), " +
        "portal (the smallest request a job portal takes; may count against its quota) or scoring (one short question to a scoring model).",
      inputSchema: z.object({
        target: z.enum(["ai", "ai_models", "portal", "scoring"]),
        portal: z.string().max(40).optional().describe("For portal: its id"),
        scorer: z.enum(SCORERS).optional().describe("For scoring"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ target, portal, scorer }) =>
      tool("dossier_settings_test", async () => {
        if (target === "ai") return via(testAiConnection({}));
        if (target === "ai_models") return via(listAiModels({}));
        if (target === "portal") {
          if (!portal) throw new ToolError("Give the portal's id.");
          return via(testPortal({ portal }));
        }
        if (!scorer) throw new ToolError("Give the scorer.");
        return via(testScoringModel({ scorer }));
      }),
  );

  server.registerTool(
    "dossier_settings_job_search_update",
    {
      title: "Switch a job portal on or off, or change its fields",
      description:
        "Settings → Job search for one portal (ids from dossier_settings_get group job_search): switch it on or off, and save its text, choice or list fields. " +
        "A portal with a note to accept (the Bundesagentur für Arbeit's) needs accept_note: true, after the user has read it. Keys go through dossier_settings_secret_set.",
      inputSchema: z.object({
        portal: z.string().min(1).max(40),
        on: z.boolean().optional(),
        accept_note: z.literal(true).optional(),
        fields: z.record(z.string().max(40), z.string().max(5000)).optional().describe("Field name → value; '' clears it. Lists are one entry a line."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ portal, on, accept_note, fields }) =>
      tool("dossier_settings_job_search_update", async () => {
        if (on === undefined && !fields) throw new ToolError("Give on, or fields to save.");
        for (const [name, typed] of Object.entries(fields ?? {})) await via(savePortalField({ portal, field: name, value: typed }));
        if (on !== undefined) await via(setPortalOn({ portal, on, ...(accept_note ? { accepted: true as const } : {}) }));
        const view = jobSearchView(await loadJobSearchConfig()).portals.find((entry) => entry.id === portal);
        return { portal, on: view?.on ?? null, fields: view?.fields.filter((field) => field.type !== "secret") ?? [] };
      }),
  );

  server.registerTool(
    "dossier_backup_run",
    {
      title: "Back up now",
      description:
        "Writes a backup now: an export of everything, as the nightly one, in Dossier's backups folder on the server (the nightly run removes it after DOSSIER_BACKUP_RETENTION_DAYS). " +
        "It holds the user's personal data but no API keys. Answers with the file's name.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async () =>
      tool("dossier_backup_run", async () => {
        const now = new Date();
        const name = await writeBackup("manual", now);
        return { written: name, backups: (await listBackups()).length };
      }),
  );

  // ─── Job agent searches ─────────────────────────────────────────────────────

  server.registerTool(
    "dossier_agent_searches_list",
    {
      title: "List the job agent's searches",
      description: "The recurring searches the job agent runs each day (Settings → Job agent), in order, with their ids. Its schedule is in dossier_settings_get group agent.",
      inputSchema: z.object({ ...paging }),
      annotations: { readOnlyHint: true },
    },
    async ({ offset, limit }) =>
      tool("dossier_agent_searches_list", async () => {
        const [searches, profiles] = await Promise.all([listAgentSearches(), listProfiles()]);
        return page(
          searches.map((search) => searchView(search, profiles)),
          offset,
          limit,
        );
      }),
  );

  server.registerTool(
    "dossier_agent_search_save",
    {
      title: "Add or change a job agent search",
      description:
        "Adds a recurring search for the job agent (name and keywords needed; at most three), or changes one by id, leaving what isn't given. move: 'up' or 'down' changes its place. " +
        "An enabled search needs a country. It only searches and scores; nothing is ever sent.",
      inputSchema: z.object({
        id: z.string().min(1).max(100).optional(),
        name: z.string().trim().min(1).max(100).optional(),
        keywords: z.string().trim().min(1).max(200).optional().describe("What to look for, e.g. 'product designer'"),
        place: z.string().max(200).optional().describe("City or region; '' for the whole country"),
        country: z.string().max(60).optional().describe("Country name or two-letter code"),
        radius_km: z.literal(RADII_KM).nullable().optional().describe("null for any distance"),
        remote_only: z.boolean().optional(),
        posted_within: z.enum(POSTED).optional(),
        experience: z.enum(EXPERIENCE).optional().describe("Lowest level, or any"),
        experience_to: z.enum(EXPERIENCE).nullable().optional().describe("Highest level of a range"),
        sort: z.enum(SEARCH_SORTS).nullable().optional().describe("date (newest first) or relevance"),
        enabled: z.boolean().optional(),
        profile: z.string().max(200).nullable().optional().describe("The profile it scores and drafts with, by name or id; null for the first"),
        all_profiles: z.boolean().optional().describe("Score against every profile instead"),
        move: z.enum(["up", "down"]).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (input) =>
      tool("dossier_agent_search_save", async () => {
        const searches = await listAgentSearches();
        const current = input.id ? searches.find((search) => search.id === input.id) : undefined;
        if (input.id && !current) throw new ToolError("There's no agent search with that id. dossier_agent_searches_list lists them.");
        const edits = [input.name, input.keywords, input.place, input.country, input.radius_km, input.remote_only, input.posted_within, input.experience, input.experience_to, input.sort, input.enabled, input.profile, input.all_profiles];
        let id = input.id;
        if (!current || edits.some((value) => value !== undefined)) {
          if (!current && (!input.name || !input.keywords)) throw new ToolError("Give name and keywords to add a search.");
          const country = input.country === undefined ? undefined : countryCodeFor(input.country) || (input.country.trim().length === 2 ? input.country.trim().toLowerCase() : "");
          if (input.country && !country) throw new ToolError(`“${input.country}” isn't a country Dossier knows. Use its name or two-letter code.`);
          const base: SearchQuery = current?.query ?? { keywords: "", place: "", country: "", radiusKm: 50, remoteOnly: false, postedWithin: "week" };
          const query: SearchQuery = {
            ...base,
            ...given({ keywords: input.keywords, place: input.place, country, remoteOnly: input.remote_only, postedWithin: input.posted_within }),
            ...(input.radius_km !== undefined ? { radiusKm: input.radius_km } : {}),
          };
          if (input.experience !== undefined) query.experience = input.experience;
          if (input.experience_to !== undefined) {
            if (input.experience_to === null) delete query.experienceTo;
            else query.experienceTo = input.experience_to;
          }
          if (input.sort !== undefined) {
            if (input.sort === null) delete query.sort;
            else query.sort = input.sort;
          }
          const profileId = input.profile === undefined ? (current?.profileId ?? null) : input.profile === null ? null : (await chooseProfile(input.profile)).id;
          const saved = await via(
            saveRecurringSearch({
              ...(id ? { id } : {}),
              name: input.name ?? current!.name,
              query,
              enabled: input.enabled ?? current?.enabled ?? true,
              sort: current?.sort ?? searches.length,
              profileId,
              allProfiles: input.all_profiles ?? current?.allProfiles ?? false,
            }),
          );
          id = saved.id;
        }
        if (input.move) await via(moveRecurringSearch({ id: id!, direction: input.move }));
        const [after, profiles] = await Promise.all([listAgentSearches(), listProfiles()]);
        const saved = after.find((search) => search.id === id)!;
        return { added: !input.id, search: searchView(saved, profiles), place_in_order: after.indexOf(saved) + 1 };
      }),
  );

  server.registerTool(
    "dossier_agent_search_delete",
    {
      title: "Delete a job agent search",
      description: "Deletes a recurring search. What it found stays in Positions. Needs confirm: true, after asking the user.",
      inputSchema: z.object({ id: z.string().min(1).max(100), confirm }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ id }) =>
      tool("dossier_agent_search_delete", async () => {
        if (!(await prisma.agentSearch.findUnique({ where: { id }, select: { id: true } }))) throw new ToolError("There's no agent search with that id.");
        await via(deleteRecurringSearch({ id }));
        return { deleted: id };
      }),
  );

  // ─── Notifications ──────────────────────────────────────────────────────────

  server.registerTool(
    "dossier_notifications_list",
    {
      title: "List notification channels",
      description: "Where Dossier sends notifications (email, webhook, ntfy), which events each gets, and the delivery log, newest first. Secrets are never shown, only has_secret.",
      inputSchema: z.object({ ...paging }),
      annotations: { readOnlyHint: true },
    },
    async ({ offset, limit }) =>
      tool("dossier_notifications_list", async () => {
        const [channels, log] = await Promise.all([listChannels(), listDeliveries()]);
        return {
          channels: channels.map(channelView),
          deliveries: page(log, offset, limit),
          events: Object.fromEntries(EVENT_NAMES.map((name) => [name, { label: EVENTS[name].label, default_on: EVENTS[name].on }])),
        };
      }),
  );

  server.registerTool(
    "dossier_notification_channel_save",
    {
      title: "Change a notification channel",
      description:
        "Changes a channel the user has already added, by id, leaving what isn't given: its name, which events it gets (events, by name), only_new, and resume: true to restart a paused one. " +
        "Channels are added, and where one sends (server, address, topic, recipient) and its secret are changed, only by the user, in Dossier's Settings → Notifications.",
      inputSchema: z.strictObject({
        id: z.string().min(1).max(100),
        name: z.string().trim().min(1).max(60).optional(),
        events: z.record(z.string().max(60), z.boolean()).optional().describe("Event name → on, from dossier_notifications_list"),
        only_new: z.boolean().optional().describe("Only when there's something new"),
        resume: z.literal(true).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ id, name, events, only_new, resume }) =>
      tool("dossier_notification_channel_save", async () => {
        const current = (await listChannels()).find((channel) => channel.id === id);
        if (!current) throw new ToolError("There's no notification channel with that id.");
        for (const event of Object.keys(events ?? {})) {
          if (!(EVENT_NAMES as string[]).includes(event)) throw new ToolError(`There's no event called “${event}”. dossier_notifications_list names them.`);
        }
        if (name) await via(saveNotificationChannel({ id, type: current.type, name, config: current.config, secret: { action: "keep" } }));
        for (const [event, on] of Object.entries(events ?? {})) await via(setNotificationEvent({ id, event, on }));
        if (only_new !== undefined) await via(setNotificationOnlyNew({ id, onlyNew: only_new }));
        if (resume) await via(resumeNotificationChannel({ id }));
        return { channel: channelView((await listChannels()).find((channel) => channel.id === id)!) };
      }),
  );

  server.registerTool(
    "dossier_notification_channel_delete",
    {
      title: "Delete a notification channel",
      description: "Deletes a channel, with its secret and its deliveries. Needs confirm: true, after asking the user.",
      inputSchema: z.object({ id: z.string().min(1).max(100), confirm }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ id }) =>
      tool("dossier_notification_channel_delete", async () => {
        if (!(await prisma.notificationChannel.findUnique({ where: { id }, select: { id: true } }))) throw new ToolError("There's no notification channel with that id.");
        await via(deleteNotificationChannel({ id }));
        return { deleted: id };
      }),
  );

  server.registerTool(
    "dossier_notification_channel_test",
    {
      title: "Send a test notification",
      description: "Sends a sample message through a channel now, as Send a test does, and says whether it arrived or why not. Only when the user asks for it.",
      inputSchema: z.object({ id: z.string().min(1).max(100) }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ id }) => tool("dossier_notification_channel_test", async () => (await via(testNotificationChannel({ id }))).result),
  );
}
