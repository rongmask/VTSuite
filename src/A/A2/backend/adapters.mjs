import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
export function adapters() {
  return Object.entries(os.networkInterfaces()).flatMap(([name, entries]) =>
    entries
      .filter((e) => e.family === 'IPv4')
      .map((e) => {
        const ip = e.address;
        const network = ip
          .split('.')
          .map((n, i) => Number(n) & Number(e.netmask.split('.')[i]))
          .join('.');
        return {
          key: name + '@' + ip,
          name,
          ip,
          network: network + '/' + (e.cidr?.split('/')[1] ?? '?'),
          internal: e.internal,
        };
      }),
  );
}

// Keep adapters without an IPv4 address visible, but out of the channel selectors.
let pendingSnapshot;
export function adapterSnapshot() {
  return (pendingSnapshot ??= readAdapters().finally(() => {
    pendingSnapshot = undefined;
  }));
}
async function readAdapters() {
  const states = new Map();
  if (process.platform === 'win32') {
    try {
      const script =
        '[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Select-Object Name,@{n="State";e={$_.OperationalStatus.ToString()}} | ConvertTo-Json -Compress';
      const { stdout } = await promisify(execFile)(
        path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, timeout: 4000 },
      );
      for (const row of [JSON.parse(stdout.trim())].flat()) states.set(row.Name, row.State);
    } catch (err) {
      console.warn('无法读取网卡连接状态', err.code || '未知');
    }
  }
  const nics = adapters().map((n) => {
    const state = states.get(n.name);
    return {
      ...n,
      connected:
        state === 'Up' ? true : ['Down', 'LowerLayerDown', 'NotPresent'].includes(state) ? false : null,
    };
  });
  const disconnected = [];
  for (const [name, state] of states) {
    if (!nics.some((n) => n.name === name) && ['Down', 'LowerLayerDown', 'NotPresent'].includes(state))
      disconnected.push(name);
  }
  return { nics, disconnected };
}

async function readConfig(root, name) {
  if (!root) return {};
  try {
    return JSON.parse(await readFile(path.join(root, '.vtsuite', name + '.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}
export async function existingNetwork(model, nics) {
  const tm = await readConfig(model.rootPath, 'telemetry');
  const tc = await readConfig(model.rootPath, 'communications');
  const names = {};
  const channels = [];
  const local = nics.find((n) => n.internal);
  const defaults = { protocol: 'UDP', group: '', timeout: 0, source: 'local' };
  for (const receiver of Object.values(tm.receivers ?? {})) {
    const nic = nics.find((n) => n.ip === receiver.listenAddress || receiver.interfaceName === n.name);
    channels.push({
      ...defaults,
      id: receiver.id,
      type: '接收',
      name: receiver.name,
      enabled: receiver.enabled !== false,
      nic: nic?.key || '',
      local: receiver.listenAddress + ':' + receiver.port,
      group: receiver.multicastGroup || '',
      peerName: '接收来源不限',
      peer: '',
    });
  }
  for (const [key, label] of [
    ['standard', '标准接口'],
    ['dynamics', '动力学接口'],
  ]) {
    const target = tc[key];
    if (!target?.host || !target.port) continue;
    const nic = target.host === '127.0.0.1' ? local : null;
    channels.push({
      ...defaults,
      id: 'endpoint-' + key,
      type: '发送',
      name: label,
      enabled: !!target.enabled,
      nic: nic?.key || '',
      local: '',
      peerName: label,
      peer: target.host + ':' + target.port,
      autoLocal: true,
    });
  }
  if (local) names[local.key] = '本机回环';
  return { channels, names, positions: {}, nodes: [] };
}
