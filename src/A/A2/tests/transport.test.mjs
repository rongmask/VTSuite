import assert from 'node:assert/strict';
import net from 'node:net';
import dgram from 'node:dgram';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { NetworkRuntime } from '../backend/transport.mjs';
import { validateNetwork } from '../shared/network.mjs';
const ip = '127.0.0.1',
  nic = { ip, name: 'loop', key: 'loop', network: '127.0.0.0/8', internal: true };
const rt = new NetworkRuntime(),
  bytes = Buffer.from([0, 255, 1, 2, 0, 128, 42]);
const row = (id, protocol, type, port, target, extra = {}) => ({
  id,
  name: id,
  protocol,
  type,
  nic: nic.key,
  local: port ? ip + ':' + port : '',
  peer: target ? ip + ':' + target : '',
  peerName: 'QA',
  enabled: true,
  timeout: 0,
  ...extra,
});
const events = [];
const apply = async (...channels) => {
  const config = { channels, names: { loop: 'loop' } };
  assert.deepEqual(validateNetwork(config, [nic]), []);
  await rt.apply('qa', config, [nic], 'v', (event, details) => events.push({ event, ...details }));
};
const status = (id) => rt.status('qa').channels.find((r) => r.id === id);
async function waitFor(test) {
  for (let i = 0; i < 160; i++) {
    if (test()) return;
    await sleep(50);
  }
  throw Error(JSON.stringify(rt.status('qa')));
}
const handles = [];
async function udp(port = 0) {
  const sock = dgram.createSocket('udp4');
  handles.push(sock);
  sock.bind(port, ip);
  await once(sock, 'listening');
  return sock;
}
async function server(port = 0) {
  const srv = net.createServer();
  handles.push(srv);
  srv.listen(port, ip);
  await once(srv, 'listening');
  return srv;
}
async function reserve(tcp = false) {
  const s = tcp ? await server() : await udp();
  const p = s.address().port;
  s.close();
  await once(s, 'close');
  return p;
}
try {
  const a = await reserve(),
    b = await reserve();
  const loop = row('loop', 'UDP', '发送', a, b, { loopback: true });
  await apply(loop);
  for (let i = 0; i < 20; i++) await rt.send('qa', 'loop', bytes);
  await waitFor(() => status('loop').received === 20);
  assert.equal(status('loop').sent, 20);
  console.log('UDP loop 20/20');
  const outside = await udp(),
    dest = outside.address().port;
  const tx = row('tx', 'UDP', '发送', a, dest, { timeout: 1 }),
    rx = row('rx', 'UDP', '接收', b, dest, { timeout: 180 });
  await apply(tx, rx);
  const got = once(outside, 'message');
  await rt.send('qa', 'tx', bytes);
  assert.deepEqual((await got)[0], bytes);
  const other = await udp();
  other.send(bytes, b, ip);
  await sleep(50);
  assert.equal(status('rx').received, 0);
  assert.equal(status('tx').lastError, '');
  outside.send(bytes, b, ip);
  await waitFor(() => status('rx').received === 1);
  await waitFor(() => events.some((e) => e.event === '接收超时' && e.通道 === 'rx'));
  assert.equal(status('rx').state, '异常');
  outside.send(bytes, b, ip);
  await waitFor(() => status('rx').state === '正常');
  assert.equal(events.filter((e) => e.event === '接收超时').length, 1);
  assert(events.some((e) => e.event === '接收恢复' && e.通道 === 'rx'));
  await apply(tx, { ...rx, enabled: false });
  assert.equal(status('tx').sent, 1);
  const held = await udp(b);
  await apply(rx);
  assert.match(status('rx').lastError, /占用/);
  held.close();
  await sleep(50);
  await apply(rx);
  assert(status('rx').running);
  console.log('UDP send, receive, filter, timeout, disable, conflict, retry OK');
  const c = await reserve(true),
    d = await reserve(true);
  const tcpLoop = row('tl', 'TCP', '双向', c, d, { loopback: true, role: '客户端' });
  await apply(tcpLoop);
  await waitFor(() => status('tl').running);
  await rt.send('qa', 'tl', bytes);
  await waitFor(() => status('tl').receivedBytes === bytes.length);
  console.log('TCP loop OK');
  const e = await reserve(true);
  await apply(row('srv', 'TCP', '双向', e, null, { role: '服务端' }));
  assert.equal(status('srv').startFailed, false);
  assert.equal(status('srv').state, '等待中');
  const client = net.connect(e, ip);
  handles.push(client);
  await once(client, 'connect');
  client.write(bytes);
  await waitFor(() => status('srv').receivedBytes === bytes.length);
  const response = once(client, 'data');
  await rt.send('qa', 'srv', bytes);
  assert.deepEqual((await response)[0], bytes);
  client.destroy();
  await waitFor(() => !status('srv').running);
  assert.equal(status('srv').state, '异常');
  console.log('TCP server duplex OK');
  const srv = await server(),
    port = srv.address().port;
  const clientChannel = row('client', 'TCP', '双向', null, port, { role: '客户端' });
  const opened = once(srv, 'connection');
  await apply(clientChannel);
  const [conn] = await opened;
  handles.push(conn);
  await waitFor(() => status('client').running);
  const response2 = once(conn, 'data');
  await rt.send('qa', 'client', bytes);
  assert.deepEqual((await response2)[0], bytes);
  conn.write(bytes);
  await waitFor(() => status('client').receivedBytes === bytes.length);
  conn.destroy();
  srv.close();
  await waitFor(() => status('client').lastError);
  const srv2 = await server(port);
  const [conn2] = await once(srv2, 'connection');
  handles.push(conn2);
  conn2.write(bytes);
  await waitFor(() => status('client').receivedBytes === bytes.length * 2);
  assert.equal(status('client').state, '正常');
  assert(events.some((e) => e.event === 'TCP 连接异常'));
  assert(events.some((e) => e.event === 'TCP 连接恢复'));
  console.log('TCP client duplex and disconnect/reconnect OK');
  await apply({ ...clientChannel, enabled: false });
  assert(!status('client'));
  await apply(
    row('tl2', 'TCP', '发送', await reserve(true), await reserve(true), { loopback: true, role: '服务端' }),
  );
  await waitFor(() => status('tl2').running);
  await rt.send('qa', 'tl2', bytes);
  await waitFor(() => status('tl2').receivedBytes === bytes.length);
  console.log('TCP reverse role loop OK');
} finally {
  await rt.dispose();
  for (const s of handles)
    try {
      s.destroy ? s.destroy() : s.close();
    } catch {}
}
