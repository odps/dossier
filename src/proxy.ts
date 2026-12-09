import { NextResponse, type NextRequest } from "next/server";

import { decodeSession, encodeSession, SESSION_COOKIE, sessionTokenOptions } from "@/lib/auth/session";
import { contentSecurityPolicy, createNonce } from "@/lib/csp";
import { messages } from "@/lib/messages";
import { PRINT_TOKEN_HEADER, verifyPrintToken } from "@/lib/pdf/print-token";

/** The Claude connector's endpoint, its sign-in and the metadata that points to them. */
const CONNECTOR_PATHS = /^\/(?:api\/(?:mcp|oauth)(?:\/|$)|\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$))/;

/**
 * Sends signed-out visitors to /login before a page renders (PRD AUTH-1),
 * and gives every page its Content-Security-Policy (E11-5). The sign-in check
 * is only the optimistic one (a valid, unexpired cookie; no database): pages,
 * layouts, actions and route handlers still check the session themselves, so
 * a matcher mistake can't expose data.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/login") return pass(request);
  // The Claude connector (#221) brings its own credentials, an OAuth token,
  // which its routes check; they answer 404 while it's off.
  if (CONNECTOR_PATHS.test(pathname)) return NextResponse.next();
  // The desktop app signing itself in (desktop.ts), and the system browser
  // (desktop-browser.ts, #365): the routes check the token or the one-time code.
  if (pathname === "/api/desktop/sign-in" || pathname === "/api/desktop/browser-link" || pathname === "/api/desktop/browser-sign-in") {
    return NextResponse.next();
  }

  const session = await decodeSession(
    request.cookies.get(SESSION_COOKIE)?.value,
    sessionTokenOptions(),
  );
  if (session) return pass(request);

  // (Xperia fork) Behind the homeserver's gateway, which has already signed
  // the visitor in: a session is opened without Dossier's own password.
  const trusted = await trustedProxySession(request);
  if (trusted) return trusted;

  // Server Actions answer a signed-out call with a friendly error themselves
  // (see action()); a redirect here would break their response.
  if (request.headers.has("next-action")) return pass(request);

  // The PDF renderer's headless Chromium opens print pages with a token
  // instead of a cookie; the page checks it again. The token is for the page
  // with its query: Fit to one page's steps are /print/base?fit=1 and so on.
  if (
    pathname.startsWith("/print/") &&
    (await verifyPrintToken(request.headers.get(PRINT_TOKEN_HEADER), `${pathname}${search}`))
  ) {
    return pass(request);
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: messages.signedOut }, { status: 401 });
  }

  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

/**
 * (Xperia fork) With DOSSIER_TRUST_PROXY_AUTH=1, a request that the
 * homeserver's gateway has signed in (it sets X-Auth-User, and removes any
 * that the browser sends) gets a session as if it had signed in here: the
 * cookie goes on the request, for the pages and actions that check it
 * themselves, and on the response. Only for a Dossier that listens on
 * 127.0.0.1 behind that gateway. On Android any app on the phone can reach
 * 127.0.0.1, so when the gateway's key is known (DOSSIER_PROXY_SECRET, which
 * the updater reads from a file only Termux can read) the header counts only
 * with that key in X-HS-Proxy-Key.
 */
async function trustedProxySession(request: NextRequest): Promise<NextResponse | null> {
  if (process.env.DOSSIER_TRUST_PROXY_AUTH !== "1" || !request.headers.get("x-auth-user")) return null;
  const key = process.env.DOSSIER_PROXY_SECRET;
  if (key && !sameKey(request.headers.get("x-hs-proxy-key") ?? "", key)) return null;
  const token = await encodeSession({ persistent: false }, sessionTokenOptions());
  request.cookies.set(SESSION_COOKIE, token);
  const response = pass(request);
  const https = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() === "https";
  response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", secure: https });
  return response;
}

/** Compares the gateway's key in constant time for keys of the same length. */
function sameKey(given: string, key: string): boolean {
  if (given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= given.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0;
}

/**
 * Lets the request through. Pages get the policy on the response, and on the
 * request too: that's where Next.js finds the nonce for its scripts. API
 * answers (JSON, files) need none.
 */
function pass(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  // Behind a reverse proxy that ends TLS, only the forwarded header knows.
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? request.nextUrl.protocol.replace(/:$/, "");
  const policy = contentSecurityPolicy(createNonce(), { dev: process.env.NODE_ENV === "development", https: protocol === "https" });
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  matcher: [
    // Everything except the health check, Next.js' own assets (scripts,
    // styles, fonts, images), the dev server's hot-reload socket and public
    // files.
    "/((?!api/health(?:/|$)|_next/static/|_next/image|_next/hmr|favicon\\.ico$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt)$).*)",
  ],
};
