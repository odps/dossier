// (Xperia fork) The homeserver's gateway signs people in before Dossier: it
// sets X-Auth-User (removing any that a client sends) and, once the updater
// has made the shared key, puts it in X-HS-Proxy-Key. With
// DOSSIER_TRUST_PROXY_AUTH=1 Dossier believes the header, but on Android any
// app on the phone can reach 127.0.0.1, so it counts only with that key
// (DOSSIER_PROXY_SECRET) when the key is known. The proxy (src/proxy.ts) and
// the MCP connector (src/app/api/mcp) both ask here; no Node.js-only APIs, as
// the proxy may run where there are none.

const GATEWAY_USER_HEADER = "x-auth-user";
const GATEWAY_KEY_HEADER = "x-hs-proxy-key";

/**
 * The gateway's account name for a request it signed in, or null. With
 * `requireKey`, a Dossier without DOSSIER_PROXY_SECRET trusts nobody: the MCP
 * connector, which acts for the whole account, asks for that.
 */
export function gatewayUser(headers: Headers, { requireKey = false }: { requireKey?: boolean } = {}): string | null {
  if (process.env.DOSSIER_TRUST_PROXY_AUTH !== "1") return null;
  const user = headers.get(GATEWAY_USER_HEADER)?.trim();
  if (!user) return null;
  const key = process.env.DOSSIER_PROXY_SECRET;
  if (!key) return requireKey ? null : user;
  return sameKey(headers.get(GATEWAY_KEY_HEADER) ?? "", key) ? user : null;
}

/** Compares the gateway's key in constant time for keys of the same length. */
function sameKey(given: string, key: string): boolean {
  if (given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= given.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0;
}
