import dns from "node:dns";
import net from "node:net";

/**
 * Checks whether an IPv4 or IPv6 literal falls into loopback, private, link-local,
 * CGNAT, documentation, unspecified, or IPv4-mapped private ranges.
 */
export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (!ip) return true;

  const ipType = net.isIP(ip);
  if (ipType === 4) {
    const parts = ip.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = parts;
    if (a === 0) return true; // 0.0.0.0/8 "this network"
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
    if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // 224.0.0.0/4 multicast & 240/4 reserved
    return false;
  }

  if (ipType === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice("::ffff:".length);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpAddress(mapped);
      }
      // Check hex-encoded IPv4 mapped e.g. ::ffff:7f00:1
      const hexParts = mapped.split(":");
      if (hexParts.length === 2 && hexParts.every((h) => /^[0-9a-f]{1,4}$/i.test(h))) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateIpAddress(v4);
      }
      return true;
    }
    if (/^(fc|fd)[0-9a-f]{2}:/i.test(ip) || /^(fc|fd)[0-9a-f]{0,2}$/i.test(ip.split(":")[0] || "")) {
      return true; // fc00::/7 Unique Local Address
    }
    if (/^fe[89ab][0-9a-f]:/i.test(ip)) return true; // fe80::/10 link-local
    if (/^ff[0-9a-f]{2}:/i.test(ip)) return true; // ff00::/8 multicast
    if (ip.startsWith("2001:db8:")) return true; // documentation
    return false;
  }

  return true;
}

export function isObviousPrivateHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    return true;
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }
  if (net.isIP(host) !== 0) {
    return isPrivateIpAddress(host);
  }
  return false;
}

export type DnsLookupFn = (
  hostname: string,
  options: { all: true; verbatim?: boolean }
) => Promise<Array<{ address: string; family: number }>>;

export async function validatePublicHttpsUrl(
  raw: string,
  options?: {
    allowedHostCheck?: (hostname: string) => boolean;
    resolveDns?: boolean;
    lookupFn?: DnsLookupFn;
  }
): Promise<{ ok: true; url: URL; ips: string[] } | { ok: false; reason: string }> {
  if (!raw || typeof raw !== "string") {
    return { ok: false, reason: "empty_url" };
  }

  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "invalid_url" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "https_required" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "credentials_disallowed" };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, reason: "non_standard_port_disallowed" };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isObviousPrivateHostname(host)) {
    return { ok: false, reason: "private_hostname_disallowed" };
  }

  if (options?.allowedHostCheck && !options.allowedHostCheck(host)) {
    return { ok: false, reason: "untrusted_host" };
  }

  if (options?.resolveDns === false) {
    return { ok: true, url: parsed, ips: [] };
  }

  if (net.isIP(host) !== 0) {
    return isPrivateIpAddress(host)
      ? { ok: false, reason: "private_ip_disallowed" }
      : { ok: true, url: parsed, ips: [host] };
  }

  try {
    const lookupFn: DnsLookupFn =
      options?.lookupFn ||
      ((h, opts) => dns.promises.lookup(h, opts));
    const records = await lookupFn(host, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false, reason: "dns_resolution_empty" };
    }
    const ips: string[] = [];
    for (const rec of records) {
      if (!rec?.address || isPrivateIpAddress(rec.address)) {
        return { ok: false, reason: "dns_resolved_private_ip" };
      }
      ips.push(rec.address);
    }
    return { ok: true, url: parsed, ips };
  } catch {
    return { ok: false, reason: "dns_resolution_failed" };
  }
}
