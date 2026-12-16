import path from 'node:path';
import { appendFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

function directory() {
  return path.join(process.env.DSH_HOME, 'logs', 'network');
}
let writes = Promise.resolve();
export const flushNetworkLog = () => writes;

export function networkLog(event, details = {}) {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString();
  const entry = JSON.stringify({ 时间: local.slice(0, -1).replace('T', ' '), 事件: event, ...details });
  writes = writes
    .then(async () => {
      const folder = directory();
      await mkdir(folder, { recursive: true });
      await appendFile(path.join(folder, 'network-' + local.slice(0, 10) + '.log'), entry + '\r\n', 'utf8');
    })
    .catch((err) => console.error('网络日志写入失败', err.message, entry));
  return writes;
}

export async function openNetworkLogs() {
  const folder = directory();
  try {
    await writes;
    await mkdir(folder, { recursive: true });
    const explorer = spawn(path.join(process.env.SystemRoot, 'explorer.exe'), [folder], { stdio: 'ignore' });
    await once(explorer, 'spawn');
    explorer.unref();
  } catch (err) {
    throw Error('无法打开网络日志目录 ' + folder + '（' + (err.code || err.message) + '）');
  }
  return { status: 'OK' };
}
