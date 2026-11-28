// Rejects anything that is not a public web address.
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { HttpError } from "../http";

const blocked4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked4.addSubnet(net, bits, "ipv4");
}

// For IPv6 only global unicast is allowed, minus the ranges that can wrap private IPv4.
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const blocked6 = new BlockList();
blocked6.addSubnet("2001::", 32, "ipv6"); // Teredo
blocked6.addSubnet("2001:db8::", 32, "ipv6"); // documentation
blocked6.addSubnet("2002::", 16, "ipv6"); // 6to4

export function isPublicAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return !blocked4.check(ip, "ipv4");
  if (version === 6) return global6.check(ip, "ipv6") && !blocked6.check(ip, "ipv6");
  return false;
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  const reject = (why: string): never => {
    throw new HttpError(400, `url: ${why}`);
  };
  let url!: URL;
  try {
    url = new URL(raw);
  } catch {
    reject("not a valid URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") reject("must start with https://");
  if (url.username || url.password) reject("must not contain credentials");
  if (url.port) reject("must use the default port");
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (isIP(host)) {
    if (!isPublicAddress(host)) reject("private and internal addresses are not allowed");
    return url;
  }
  if (!host.includes(".") || /(^|\.)(localhost|local|internal|lan|home|corp|home\.arpa|onion)$/.test(host)) {
    reject("private and internal addresses are not allowed");
  }
  let addresses: { address: string }[] = [];
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    reject("host does not resolve");
  }
  if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
    reject("private and internal addresses are not allowed");
  }
  return url;
}
