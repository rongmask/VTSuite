import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import dgram from 'node:dgram';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { environment, connectNetwork, releaseNetwork } from '../../../framework/environment.mjs';
import { transport } from '../backend/transport.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
const home = mkdtempSync(join(tmpdir(), 'vt-log-test-'));
process.env.DSH_HOME = home;
const folder = join(home, 'logs', 'network');
const model = {
  id: 'loop-test',
  environment: { network: { revision: '', active: { channels: [], names: {}, positions: {}, nodes: [] } } },
};
const data = { models: [model] };
const catalog = { filename: 'temp/test.json', load: async () => data, change: async (_, fn) => fn(data) };
const call = (op, params = {}) =>
  environment(
    'env.' + op,
    { modelId: model.id, revision: model.environment.network.revision, ...params },
    null,
    { catalog, actor: { id: 'qa', username: 'qa' } },
  );
const nic = (await call('read')).nics.find((n) => n.internal && n.ip === '127.0.0.1').key;
const sockets = [];
for (let i = 0; i < 3; i++) {
  const socket = dgram.createSocket('udp4');
  socket.bind(0, '127.0.0.1');
  await once(socket, 'listening');
  sockets.push(socket);
}
const [local, peer, held] = sockets.map((s) => '127.0.0.1:' + s.address().port);
for (const s of sockets.slice(0, 2)) {
  s.close();
  await once(s, 'close');
}
const loop = {
  id: 'loop',
  name: '本机回环',
  nic,
  local,
  peer,
  peerName: '本机回环',
  protocol: 'UDP',
  type: '发送',
  timeout: 0,
  enabled: true,
  loopback: true,
};
const config = { names: { [nic]: '本机回环' }, channels: [loop], positions: {}, nodes: [] };
async function check(count) {
  for (let i = 0; i < count; i++) await transport.send(model.id, loop.id, Buffer.from([1, 2, 3, i]));
  await sleep(120);
  const s = (await call('runtime')).runtime.channels[0];
  assert.equal(s.lastError, '');
  assert.equal(s.received, count);
  assert.equal(s.sent, count);
  assert.equal(s.state, '正常');
  console.log(loop.name, s);
}
try {
  config.channels.push({
    ...loop,
    id: 'busy',
    name: '端口冲突',
    loopback: false,
    type: '接收',
    local: held,
    peer: '',
  });
  await call('save', { config });
  assert.equal(transport.status(model.id).channels.length, 0);
  const result = await call('apply');
  assert.equal(result.runtime.channels.filter((c) => c.startFailed).length, 1);
  assert.match(result.runtime.channels[1].lastError, /占用/);
  await check(20);
  config.channels.pop();
  config.channels.push({
    ...loop,
    id: 'gone',
    name: '旧网卡',
    nic: 'removed@127.0.0.1',
    local: held,
    loopback: false,
    type: '接收',
    peer: '',
  });
  await transport.dispose();
  let close;
  connectNetwork({
    get: () => ({ catalog }),
    effect: (fn) => {
      close = fn();
    },
  });
  for (let i = 0; i < 120 && !transport.status(model.id).channels[0]?.running; i++) await sleep(50);
  const missing = transport.status(model.id).channels[1];
  assert(missing.startFailed);
  assert.match(missing.lastError, /网卡.*不可用/);
  await check(5);
  await close();
  config.channels.pop();
  assert.equal(transport.status(model.id).channels.length, 0);
  await call('apply');
  await releaseNetwork(model.id);
  assert.equal(transport.status(model.id).channels.length, 0);
  const logs = readdirSync(folder).flatMap((file) =>
    readFileSync(join(folder, file), 'utf8').trim().split(/\r?\n/).map(JSON.parse),
  );
  const failures = logs.filter((r) => r.事件 === '通道启动失败');
  assert.equal(failures.length, 2);
  assert.equal(failures[0].阶段, '应用配置');
  assert.equal(failures[0].通道, '端口冲突');
  assert.equal(failures[0].错误码, 'EADDRINUSE');
  assert.equal(failures[0].本地地址, held);
  assert.equal(failures[0].型号, model.id);
  assert.equal(failures[1].阶段, '重启恢复');
  assert.equal(failures[1].通道, '旧网卡');
  assert.match(failures[1].原因, /网卡.*不可用/);
  assert.equal(logs.at(-1).启动失败数, 0);
  console.log('restore, release and separate network logs OK');
} finally {
  sockets[2].close();
  await transport.dispose();
  rmSync(home, { recursive: true, force: true });
}
