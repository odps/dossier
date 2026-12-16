import { gatewayUser } from "@/lib/auth/gateway";
import { logServerError } from "@/lib/log";
import { collectHomeserverNotices } from "@/lib/notifications/notify";

/**
 * (Xperia fork) GET /api/avisos: the homeserver's gateway collects, every
 * minute, the notifications for the Homeserver channel and sends each through
 * its Telegram bot, as it does for the suite's other apps. Handed over once:
 * they're marked sent as they leave. Only the gateway's own call counts: it
 * comes with its key and without X-Forwarded-For, which the gateway adds to
 * every request it passes on from outside.
 */
export async function GET(request: Request): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  if (!gatewayUser(request.headers, { requireKey: true }) || request.headers.has("x-forwarded-for")) {
    return Response.json({ error: "Only the homeserver's gateway collects these." }, { status: 401, headers });
  }
  try {
    return Response.json(await collectHomeserverNotices(), { headers });
  } catch (error) {
    logServerError("notifications", error);
    return Response.json({ error: "Couldn't read the notifications." }, { status: 500, headers });
  }
}
