import { gatewayUser } from "@/lib/auth/gateway";
import { logServerError } from "@/lib/log";
import { collectHomeserverNotices } from "@/lib/notifications/notify";

/**
 * (Xperia fork) GET /api/avisos: the homeserver's gateway collects, every
 * minute, the notifications for the Homeserver channel and sends each through
 * its Telegram bot, as it does for the suite's other apps. Handed over once:
 * they're marked sent as they leave. Only with the gateway's key and account
 * (X-Forwarded-For tells nothing here: Next.js adds it to every request).
 */
export async function GET(request: Request): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  if (!gatewayUser(request.headers, { requireKey: true })) {
    return Response.json({ error: "Only the homeserver's gateway collects these." }, { status: 401, headers });
  }
  try {
    return Response.json(await collectHomeserverNotices(), { headers });
  } catch (error) {
    logServerError("notifications", error);
    return Response.json({ error: "Couldn't read the notifications." }, { status: 500, headers });
  }
}
