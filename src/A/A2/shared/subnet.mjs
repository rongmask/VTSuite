import { subnetBounds } from './network.mjs';
const ipv4 = (n) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.');
export function subnetInfo(cidr) {
  const bounds = subnetBounds(cidr);
  if (!bounds) return null;
  const { bits, size, start, end } = bounds;
  const octets = ipv4(start).split('.').map(Number);
  const info = { range: ipv4(start) + ' ～ ' + ipv4(end), mask: ipv4(2 ** 32 - size) };
  let { low, high } = bounds;
  if (bits === 31) info.note = '这个网段只有两个地址，适合两台设备直接通信。';
  if (bits === 32) info.note = '这个网段只包含一个 IP 地址。';
  if (bits >= 8 && octets[0] === 127) {
    info.note = '只能本设备内部通信，适合本机软件联调。';
    info.loopback = true;
    info.count = size;
    if (start <= 0x7f000001 && end >= 0x7f000001) info.hosts = '127.0.0.1';
    return info;
  } else if (bits >= 16 && octets[0] === 169 && octets[1] === 254) {
    info.note = '只能与同一条网络链路上的设备通信，不能跨路由器通信。';
  }
  info.count = Math.max(0, high - low + 1);
  info.hosts = !info.count ? '不适用' : low === high ? ipv4(low) : ipv4(low) + ' ～ ' + ipv4(high);
  return info;
}
