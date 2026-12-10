import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { isAiUsable } from "@/lib/ai/config";
import { exportFileName } from "@/lib/data-export";
import { prisma } from "@/lib/prisma";
import { listProfiles, openProfileId } from "@/lib/profiles";
import { lastKnownTimeZone } from "@/lib/time-zone";
import { appVersion } from "@/lib/version";

import { readClient } from "./oauth";
import { tool, type SuiteContext } from "./suite";

// (Xperia fork) Who the agent is connected as, and the account's data as a
// whole: what it holds and where to download it. Dossier has one user and
// no accounts; the homeserver gateway's account is the one that signed in.

export function registerAccountTools(server: McpServer, { caller, origin, linkTo }: SuiteContext): void {
  server.registerTool(
    "dossier_account_info",
    {
      title: "Who am I and which Dossier",
      description:
        "Who this connection acts as (the homeserver gateway's account, or an app signed in with Dossier's own OAuth), Dossier's version and address, " +
        "the profiles and the open one, how many applications, the time zone and whether the AI model is ready. Start here.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () =>
      tool("dossier_account_info", async () => {
        const [profiles, open, applications, timeZone, aiReady, client] = await Promise.all([
          listProfiles(),
          openProfileId(),
          prisma.application.count({ where: { awaitingReview: false } }),
          lastKnownTimeZone(),
          isAiUsable(),
          caller.via === "oauth" ? readClient(caller.clientId) : null,
        ]);
        return {
          app: "Dossier",
          version: appVersion,
          address: origin,
          connected_as: caller.via === "gateway" ? { via: "homeserver gateway", user: caller.user } : { via: "Dossier OAuth", app: client?.name ?? "unknown app" },
          scope: "the whole Dossier: one user, every profile and setting",
          profiles: profiles.map((profile) => profile.name),
          open_profile: profiles.find((profile) => profile.id === open)?.name ?? null,
          applications,
          time_zone: timeZone,
          ai_ready: aiReady,
          links: { dashboard: linkTo("/"), profile: linkTo("/profile"), settings: linkTo("/settings") },
          tool_names: "dossier_<area>[_<object>]_<verb>: get and list read, update changes the fields given, save adds (no id) or changes (with id), delete needs confirm: true, secret_set is write-only",
        };
      }),
  );

  server.registerTool(
    "dossier_account_export",
    {
      title: "Export all data",
      description:
        "What a full export of Dossier holds, and the link that downloads it as one JSON file (Settings → Your data). The file isn't sent here: open the link in a browser signed in to Dossier. " +
        "It holds the user's personal data, without API keys.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () =>
      tool("dossier_account_export", async () => {
        const [profiles, applications, documents, contacts, themes, channels, searches, postings] = await Promise.all([
          prisma.profile.count(),
          prisma.application.count(),
          prisma.document.count(),
          prisma.contact.count(),
          prisma.theme.count({ where: { builtIn: false } }),
          prisma.notificationChannel.count(),
          prisma.agentSearch.count(),
          prisma.posting.count(),
        ]);
        return {
          download_url: linkTo("/api/export"),
          file_name: exportFileName(),
          holds: { profiles, applications, documents, contacts, custom_themes: themes, notification_channels: channels, agent_searches: searches, postings },
          left_out: "API keys and other secrets, and what belongs to this install only (connector, update checks)",
          note: "Keep the file private: it has the profile, contact details and every application.",
        };
      }),
  );
}
