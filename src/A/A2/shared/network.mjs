export function parseEndpoint(text, optional = false) {
  if (!text && optional) return {};
  const match = /^(\d+\.\d+\.\d+\.\d+)(?::(\d{1,5}))?$/.exec(text);
  if (!match || !validIP(match[1])) return null;
  if (!match[2]) return optional ? { ip: match[1] } : null;
  const port = Number(match[2]);
  return port > 0 && port <= 65535 ? { ip: match[1], port } : null;
}

function validIP(ip) {
  return ip.split('.').every((n) => String(Number(n)) === n && Number(n) <= 255);
}

const numberOf = (ip) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0);
const formatIP = (n) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.');
export function subnetBounds(cidr) {
  const match = /^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/.exec(cidr);
  if (!match || !validIP(match[1]) || Number(match[2]) > 32) return null;
  const bits = Number(match[2]),
    size = 2 ** (32 - bits);
  const start = Math.floor(numberOf(match[1]) / size) * size,
    end = start + size - 1;
  let low = start + Number(bits < 31),
    high = end - Number(bits < 31);
  if (bits >= 16 && start >>> 16 === 0xa9fe) {
    low = Math.max(low, 0xa9fe0100);
    high = Math.min(high, 0xa9fefeff);
  }
  return { start, end, low, high, bits, size };
}
export function inSubnet(ip, cidr) {
  const range = subnetBounds(cidr),
    value = numberOf(ip);
  return !!range && value >= range.start && value <= range.end;
}
export function addressError(address, adapter, optional = true) {
  const endpoint = parseEndpoint(address, optional);
  if (!endpoint) return optional ? '请填写有效的 IPv4 地址或 IPv4:端口' : '请填写有效的 IPv4:端口';
  if (!endpoint.ip) return '';
  const ip = endpoint.ip,
    first = Number(ip.split('.')[0]);
  if (!first || first >= 224) return '请填写有效的设备单播地址';
  if (!adapter || adapter.key === 'external') return '';
  const range = subnetBounds(adapter.network);
  if (!range) return '无法确定所选网段，请刷新网卡信息';
  const value = numberOf(ip);
  if (value < range.start || value > range.end) return ip + ' 不属于 ' + adapter.network;
  if (value < range.low || value > range.high)
    return range.low > range.high
      ? '所选网段无可用主机地址'
      : '可用主机地址为 ' + formatIP(range.low) + ' ～ ' + formatIP(range.high);
  return '';
}
export const optionalPeer = (ch) => (ch.protocol === 'TCP' ? ch.role === '服务端' : ch.type === '接收');
export const tcpClient = (ch) => ch.protocol === 'TCP' && ch.role === '客户端';
export const canReceive = (ch) => ch.loopback || ['接收', '双向'].includes(ch.type);
export function loopError(adapter, a, b) {
  if (
    !adapter?.internal ||
    !adapter.ip?.startsWith('127.') ||
    a?.ip !== adapter.ip ||
    b?.ip !== adapter.ip ||
    !a.port ||
    !b.port
  )
    return '仅允许同一本机回环地址的两个端口自连';
  return a.port === b.port ? '回环收发端口不能相同' : '';
}

export function validateNetwork(config, adapters, channelErrors = new Map()) {
  const { channels, names } = config;
  const errors = [];
  const missingNames = new Map();
  const used = new Set();
  const ids = new Set();
  const bindings = [];
  const adaptersByKey = new Map(adapters.map((n) => [n.key, n]));
  function checkNode(node, portRequired, context = '节点') {
    const adapter = adaptersByKey.get(node.nic);
    const issue =
      !node.address || !parseEndpoint(node.address, !portRequired)
        ? '请检查地址和端口'
        : node.nic && node.nic !== 'external' && !adapter
          ? '所选网卡不可用'
          : addressError(node.address, adapter);
    if (issue) errors.push(context + '「' + node.name + '」' + (node.address || '地址为空') + '，' + issue);
  }
  for (const node of config.nodes || []) checkNode(node, false);
  for (const link of config.diagramLinks || []) {
    const title = '示意通道「' + (link.name || '未命名') + '」';
    checkNode(link.from, true, title + (link.type === '双向' ? '设备 A' : '发送端'));
    checkNode(link.to, true, title + (link.type === '双向' ? '设备 B' : '接收端'));
  }
  for (const port of config.localPorts || []) {
    const endpoint = parseEndpoint(port.address);
    if (!endpoint || endpoint.ip !== adaptersByKey.get(port.nic)?.ip)
      errors.push('本机端口 ' + port.address + ' 与网卡不匹配');
  }
  for (const [i, ch] of channels.entries()) {
    const problems = [];
    const rx = ch.type === '接收';
    const tcp = ch.protocol === 'TCP';
    const local = parseEndpoint(ch.local, tcpClient(ch));
    const peer = parseEndpoint(ch.peer, optionalPeer(ch));
    const adapter = adapters.find((n) => n.key === ch.nic);
    if (!ch.id || ids.has(ch.id)) problems.push('通道标识重复或缺失');
    ids.add(ch.id);
    const label = '「' + (ch.name.trim() || '未命名通道 ' + (i + 1)) + '」';
    if (!ch.name.trim()) problems.push('请填写通道名称');
    else if (used.has(ch.name.trim().toLowerCase())) problems.push('通道名称重复，请修改');
    used.add(ch.name.trim().toLowerCase());
    if (
      !['UDP', 'TCP'].includes(ch.protocol) ||
      !['接收', '发送', ...(tcp ? ['双向'] : [])].includes(ch.type)
    )
      problems.push('请检查通信协议和方向');
    if (tcp && !['客户端', '服务端'].includes(ch.role)) problems.push('请选择本机连接角色');
    if (tcp && ch.group) problems.push('TCP 不支持组播');
    if (!adapter) problems.push(ch.nic ? '网卡 ' + ch.nic + ' 不可用，请重新选择所属网段' : '请选择所属网段');
    else if (!names[ch.nic]?.trim()) {
      if (!missingNames.has(adapter)) missingNames.set(adapter, []);
      missingNames.get(adapter).push(label);
    }
    const automatic =
      !tcp && !rx && ch.autoLocal && !ch.local && ['endpoint-standard', 'endpoint-dynamics'].includes(ch.id);
    if (!local && !automatic) problems.push('本地地址应为 IPv4:端口');
    if (ch.loopback) {
      const reason = loopError(adapter, local, peer);
      if (reason) problems.push(reason);
      if (rx || ch.group) problems.push('回环通道不支持单独接收或组播');
    }
    for (const endpoint of ch.loopback ? [local, peer] : [local]) {
      if (!endpoint) continue;
      if (
        adapter &&
        endpoint.ip &&
        endpoint.ip !== adapter.ip &&
        !(optionalPeer(ch) && endpoint.ip === '0.0.0.0')
      )
        problems.push('本地地址与网卡不匹配');
      const conflict = bindings.find(
        (b) =>
          b.protocol === ch.protocol &&
          b.port === endpoint.port &&
          (b.ip === endpoint.ip || b.ip === '0.0.0.0' || endpoint.ip === '0.0.0.0'),
      );
      if (conflict && ch.enabled)
        problems.push('本地端口 ' + endpoint.port + ' 与「' + conflict.name + '」冲突');
      if (ch.enabled && endpoint.port) bindings.push({ ...endpoint, protocol: ch.protocol, name: ch.name });
    }
    if (!ch.peerName.trim()) problems.push('请填写对端名称');
    if (peer && !ch.loopback) {
      const reason = addressError(ch.peer, adapter, optionalPeer(ch));
      if (reason) problems.push(reason);
    }
    if (!peer)
      problems.push(
        optionalPeer(ch)
          ? '对端地址请留空或填写 IPv4 或 IPv4:端口'
          : tcp
            ? '请填写服务端 IPv4:端口'
            : '发送必须填写对端 IPv4:端口',
      );
    if (
      ch.group &&
      (!/^\d+\.\d+\.\d+\.\d+$/.test(ch.group) ||
        !validIP(ch.group) ||
        +ch.group.split('.')[0] < 224 ||
        +ch.group.split('.')[0] > 239)
    )
      problems.push('组播地址无效');
    if (canReceive(ch) && (!Number.isInteger(ch.timeout) || ch.timeout < 0 || ch.timeout > 86400000))
      problems.push('接收超时应为 0 至 86400000 毫秒的整数');
    // Only legacy channels with an explicit forwarding reference need this check.
    if (!rx && ch.source && ch.source !== 'local') {
      const from = channels.find((c) => c.id === ch.source && c.id !== ch.id && canReceive(c));
      const visited = new Set([ch.id]);
      for (
        let next = from;
        next && (next.loopback || next.type === '双向');
        next = channels.find((c) => c.id === next.source)
      ) {
        if (visited.has(next.id)) {
          problems.push('转发来源不能循环引用');
          break;
        }
        visited.add(next.id);
      }
      if (!from) problems.push('原转发关系引用的接收通道无效');
      else if (ch.enabled && !from.enabled) problems.push('引用的接收通道已停用');
    }
    if (adapter && !names[ch.nic]?.trim()) channelErrors.set(ch, '请在服务器网络信息中填写网段名称');
    if (problems.length) channelErrors.set(ch, problems.join('，'));
    if (problems.length) errors.push('通道' + label + '：' + problems.join('，'));
  }
  for (const [adapter, labels] of missingNames) {
    errors.push(
      '通道' +
        labels.join('、') +
        '使用的网卡 ' +
        adapter.name +
        '（' +
        adapter.ip +
        '）缺少网段名称，请在“服务器网络信息”中填写。',
    );
  }
  return errors;
}
