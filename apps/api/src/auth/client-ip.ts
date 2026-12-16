type IpRequest = {
  header(name: string): string | undefined;
  socket?: { remoteAddress?: string | null };
};

export function clientIp(request: IpRequest, trustedHops: number): string | undefined {
  const socketIp = normalizeIp(request.socket?.remoteAddress);
  if (!Number.isInteger(trustedHops) || trustedHops <= 0) return socketIp;
  const header = request.header('x-forwarded-for');
  if (!header || /[\r\n]/.test(header)) return socketIp;
  const parts = header.split(',').map((part) => normalizeIp(part)).filter((part): part is string => Boolean(part));
  const index = parts.length - trustedHops;
  if (index < 0) return socketIp;
  return parts[index] ?? socketIp;
}

function normalizeIp(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  let ip = value.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) ip = ip.slice('::ffff:'.length);
  if (!ip || ip.length > 64 || !/^[a-f0-9:.]+$/.test(ip)) return undefined;
  return ip;
}
