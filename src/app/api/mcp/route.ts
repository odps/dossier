import { createMcpHandler } from "@modelcontextprotocol/server";

import { gatewayUser } from "@/lib/auth/gateway";
import { connectorSince, mcpUrl, SCOPE, verifyAccessToken } from "@/lib/connector/oauth";
import type { Caller } from "@/lib/connector/suite";
import { createDossierServer } from "@/lib/connector/tools";
import { publicOrigin } from "@/lib/google/origin";
import { logServerError } from "@/lib/log";
import { loadSettings } from "@/lib/settings-data";

// The Claude connector (#221): Dossier as a remote MCP server (Streamable
// HTTP) at /api/mcp, for Claude's custom connectors. Each request gets a
// server of its own, without an MCP session, for the 2025 protocol Claude
// speaks today and the 2026-07-28 one. It answers 404 while the connector is
// off in Settings, and needs an access token from Dossier's own sign-in
// (src/lib/connector/oauth.ts); the proxy lets it through without a session.
//
// (Xperia fork) Behind the homeserver's gateway, which takes the
// Authorization header for its own tokens and never passes it on, a request
// the gateway signed in counts instead: X-Auth-User with the gateway's key
// (src/lib/auth/gateway.ts), only with DOSSIER_TRUST_PROXY_AUTH=1 and
// DOSSIER_PROXY_SECRET set. It gets the whole connector, like a token.

// The address links in answers point to, and who connected, come along with the token's details.
const handler = createMcpHandler(
  ({ authInfo }) =>
    createDossierServer(typeof authInfo?.extra?.origin === "string" ? authInfo.extra.origin : "", (authInfo?.extra?.caller as Caller | undefined) ?? { via: "oauth", clientId: authInfo?.clientId ?? "" }),
  { onerror: (error) => logServerError("MCP connector", error) },
);

/** "Sign in first", with where the app finds out how (RFC 9728). Any MCP app gets it, not only Claude (#281). */
function unauthorized(origin: string): Response {
  return Response.json(
    { error: "invalid_token", error_description: "Connect this app to Dossier first." },
    { status: 401, headers: { "www-authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="${SCOPE}"` } },
  );
}

/** Who's asking: the gateway's account, or an app with one of Dossier's own access tokens; null for neither. */
async function callerOf(request: Request): Promise<{ caller: Caller; token: string } | null> {
  const user = gatewayUser(request.headers, { requireKey: true });
  if (user) return { caller: { via: "gateway", user }, token: "gateway" };
  const token = /^Bearer\s+(\S.*)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const access = await verifyAccessToken(token);
  return access ? { caller: { via: "oauth", clientId: access.clientId }, token: token! } : null;
}

/**
 * (Xperia fork) The address for links: an agent on the phone itself reaches
 * the gateway at 127.0.0.1, which is no use to the user, so then it's the
 * address the user last opened Dossier at, as notifications' links are.
 */
async function linkOrigin(request: Request, caller: Caller): Promise<string> {
  const origin = publicOrigin(request);
  if (caller.via !== "gateway" || !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin)) return origin;
  return (await loadSettings()).lastOrigin ?? origin;
}

async function handle(request: Request): Promise<Response> {
  if (!(await connectorSince())) return new Response(null, { status: 404 });
  const found = await callerOf(request);
  if (!found) return unauthorized(publicOrigin(request));
  const { caller, token } = found;
  const origin = await linkOrigin(request, caller);
  try {
    const clientId = caller.via === "oauth" ? caller.clientId : `gateway:${caller.user}`;
    return await handler.fetch(request, { authInfo: { token, clientId, scopes: [SCOPE], extra: { origin, caller } } });
  } catch (error) {
    logServerError(`MCP connector ${mcpUrl(origin)}`, error);
    return Response.json({ jsonrpc: "2.0", error: { code: -32603, message: "Dossier couldn't answer that." }, id: null }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
