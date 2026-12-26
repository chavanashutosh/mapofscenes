import { isIP } from "node:net";

/** Return a clean IP address, or undefined when the header value is not an IP. */
function cleanIp(value: string | null | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  if (isIP(raw)) return raw.toLowerCase();
  // Allow "1.2.3.4:5678" and "[2001:db8::1]:443" from proxy headers.
  const match = raw.match(/^\[([^\]]+)\](?::\d+)?$/) || raw.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  const ip = match?.[1];
  if (ip && isIP(ip)) return ip.toLowerCase();
  return undefined;
}

/**
 * Client key for the AI rate limit.
 *
 * Behind Cloudflare, CF-Connecting-IP is set by Cloudflare from the real
 * visitor IP. Clients cannot spoof it through Cloudflare, but the origin must
 * only accept traffic from Cloudflare for this to be fully safe.
 *
 * Without that header, only the right-most X-Forwarded-For hop is used,
 * because earlier entries can be supplied by the client.
 */
export function clientKeyFromHeaders(headers: Headers): string {
  const cf = cleanIp(headers.get("cf-connecting-ip"));
  if (cf) return cf;

  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const rightmost = forwarded?.[forwarded.length - 1];
  const proxyIp = cleanIp(rightmost);
  if (proxyIp) return proxyIp;

  const real = cleanIp(headers.get("x-real-ip"));
  if (real) return real;

  return "local";
}
