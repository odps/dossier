// (Xperia fork) The homeserver's gateway signs people in before Dossier: it
// sets X-Auth-User (removing any that a client sends) and puts the key it
// shares with the apps in X-HS-Proxy-Key. With DOSSIER_TRUST_PROXY_AUTH=1
// Dossier believes the header, but any app on the phone can reach 127.0.0.1,
// so only together with that key (DOSSIER_PROXY_SECRET). Without the key
// nobody is believed, and Dossier doesn't start (gatewayProblem, asked by
// scripts/termux/start.ts and src/lib/env.ts). The proxy (src/proxy.ts), the
// MCP connector (src/app/api/mcp) and /api/avisos all ask here; no
// Node.js-only APIs, as the proxy may run where there are none.

const GATEWAY_USER_HEADER = "x-auth-user";
const GATEWAY_KEY_HEADER = "x-hs-proxy-key";

/** Why Dossier can't start behind the gateway with this environment, or null. */
export function gatewayProblem(source: Record<string, string | undefined>): string | null {
  if (source.DOSSIER_TRUST_PROXY_AUTH !== "1" || source.DOSSIER_PROXY_SECRET?.trim()) return null;
  return "DOSSIER_TRUST_PROXY_AUTH is 1, but DOSSIER_PROXY_SECRET is not set. Set it to the key the gateway sends in X-HS-Proxy-Key (on the homeserver, its updater keeps it in env/proxy.key), or unset DOSSIER_TRUST_PROXY_AUTH.";
}

/** The gateway's account name for a request it signed in, or null. */
export function gatewayUser(headers: Headers): string | null {
  if (process.env.DOSSIER_TRUST_PROXY_AUTH !== "1") return null;
  const key = process.env.DOSSIER_PROXY_SECRET;
  if (!key?.trim()) return null;
  const user = headers.get(GATEWAY_USER_HEADER)?.trim();
  return user && sameKey(headers.get(GATEWAY_KEY_HEADER) ?? "", key) ? user : null;
}

/** Compares the gateway's key in constant time for keys of the same length. */
function sameKey(given: string, key: string): boolean {
  if (given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= given.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0;
}
