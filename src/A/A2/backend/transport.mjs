import net from 'node:net';
import dgram from 'node:dgram';
import { parseEndpoint, tcpClient, canReceive, validateNetwork } from '../shared/network.mjs';

function message(err) {
  const messages = {
    EADDRINUSE: '端口已被占用',
    EADDRNOTAVAIL: '本地地址不可用',
    EACCES: '无端口访问权限',
    ECONNREFUSED: '对端拒绝连接',
    ECONNRESET: '连接已重置',
    ENETUNREACH: '网络不可达',
    EHOSTUNREACH: '对端不可达',
    ETIMEDOUT: '连接超时',
  };
  return (messages[err.code] || err.message) + (err.port ? '（' + err.port + '）' : '');
}
const match = (peer, ip, port) => (!peer.ip || peer.ip === ip) && (!peer.port || peer.port === port);

class Transport {
  constructor(ch, nic, key, log) {
    this.log = log;
    this.ch = ch;
    this.key = key;
    this.nic = nic;
    this.local = parseEndpoint(ch.local, true);
    this.peer = parseEndpoint(ch.peer, true);
    this.tcp = ch.protocol === 'TCP';
    this.rx = canReceive(ch);
    this.tx = ch.loopback || ch.type !== '接收';
    this.handles = new Set();
    this.stats = {
      id: ch.id,
      protocol: ch.protocol,
      running: false,
      received: 0,
      sent: 0,
      receivedBytes: 0,
      sentBytes: 0,
      lastRx: 0,
      lastTx: 0,
      lastError: '',
      reason: '等待启动',
    };
  }
  track(socket) {
    this.handles.add(socket);
    socket.once('close', () => this.handles.delete(socket));
    return socket;
  }
  stop() {
    this.closed = true;
    clearTimeout(this.retry);
    clearTimeout(this.rxTimer);
    for (const socket of this.handles) {
      try {
        if (socket.destroy) socket.destroy();
        else socket.close();
      } catch {}
    }
    this.handles.clear();
  }
  report(event, err) {
    if (!this.log) return;
    const ch = this.ch;
    this.log(event, {
      通道: ch.name,
      通道ID: ch.id,
      协议: ch.protocol,
      角色: ch.role,
      方向: ch.type,
      回环: !!ch.loopback,
      网卡: ch.nic,
      本地地址: ch.local || '自动',
      对端名称: ch.peerName,
      对端地址: ch.peer || '不限',
      组播: ch.group || undefined,
      原因: err && message(err),
      错误码: err?.code,
      系统操作: err?.syscall,
      系统信息: err?.code ? err.message : undefined,
    });
  }
  connectionError(err) {
    if (this.closed) return;
    const reason = message(err);
    const now = Date.now();
    if (this.reported !== reason || now - this.reportedAt >= 60000) {
      this.report('TCP 连接异常', err);
      this.reported = reason;
      this.reportedAt = now;
    }
    this.stats.lastError = reason;
  }
  fail(err) {
    if (this.closed) return;
    if (!this.failed || this.stats.lastError !== message(err))
      this.report(this.stats.since ? '通道运行故障' : '通道启动失败', err);
    this.stats.lastError = message(err);
    this.stats.running = false;
    this.failed = true;
  }
  ready() {
    if (this.reported) {
      this.report('TCP 连接恢复');
      this.reported = null;
    }
    this.timedOut = false;
    Object.assign(this.stats, {
      running: true,
      lastError: '',
      since: Date.now(),
      reason: this.rx ? '等待接收数据' : '等待发送',
    });
    this.failed = false;
    this.watchReceive();
  }
  // Track timeout transitions even when nobody has the overview open.
  watchReceive() {
    clearTimeout(this.rxTimer);
    const s = this.stats;
    if (this.closed || !s.running || !this.rx || !this.ch.timeout) return;
    const remaining = Math.max(s.lastRx, s.since) + this.ch.timeout - Date.now();
    if (remaining > 0) {
      this.rxTimer = setTimeout(() => this.watchReceive(), remaining);
      this.rxTimer.unref();
    } else if (!this.timedOut) {
      this.timedOut = true;
      this.report('接收超时', Error(this.timeoutReason()));
    }
  }
  timeoutReason() {
    return '接收超时（超过 ' + this.ch.timeout + ' 毫秒未收到数据）';
  }
  receive(buf) {
    if (this.closed || !this.rx) return;
    const s = this.stats;
    s.received++;
    s.receivedBytes += buf.length;
    s.lastRx = Date.now();
    if (this.timedOut) {
      this.timedOut = false;
      this.report('接收恢复');
      this.watchReceive();
    }
    if (!this.failed && !this.sendError && !this.reported) s.lastError = '';
  }
  snapshot() {
    const s = { ...this.stats, startFailed: !!this.failed };
    const last = Math.max(s.lastRx, s.lastTx);
    if (
      s.running &&
      this.rx &&
      this.ch.timeout &&
      Date.now() - Math.max(s.lastRx, s.since) >= this.ch.timeout &&
      !s.lastError
    )
      s.lastError = this.timeoutReason();
    s.state = s.lastError ? '异常' : s.running && last && last >= s.since ? '正常' : '等待中';
    return s;
  }
  // Only internal callers may write to an already configured destination.
  async send(buf) {
    if (!Buffer.isBuffer(buf) || !buf.length) throw Error('需要非空字节数据');
    if (!this.tx || !this.stats.running || this.closed || !this.sender) throw Error('发送通道未就绪');
    const socket = this.sender;
    try {
      await new Promise((resolve, reject) => {
        const done = (e) => (e ? reject(e) : resolve());
        if (this.tcp) socket.write(buf, done);
        else socket.send(buf, this.peer.port, this.peer.ip, done);
      });
      if (this.sendError) {
        this.report('发送恢复');
        this.sendError = null;
      }
      this.stats.sent++;
      this.stats.sentBytes += buf.length;
      this.stats.lastTx = Date.now();
      if (!this.failed && !this.reported) this.stats.lastError = '';
    } catch (e) {
      this.stats.lastError = message(e);
      if (this.sendError !== this.stats.lastError) this.report('发送失败', e);
      this.sendError = this.stats.lastError;
      throw e;
    }
  }
  async udpSocket(endpoint, receive) {
    const socket = this.track(dgram.createSocket('udp4'));
    socket.on('error', (e) => this.fail(e));
    if (receive)
      socket.on('message', (buf, info) => {
        if (match(this.ch.loopback ? this.local : this.peer, info.address, info.port)) this.receive(buf);
      });
    await new Promise((resolve, reject) => {
      socket.once('error', reject);
      socket.bind({ address: endpoint.ip || this.nic.ip, port: endpoint.port || 0, exclusive: true }, () => {
        socket.off('error', reject);
        resolve();
      });
    });
    if (this.closed) throw Error('通道已关闭');
    if (receive && this.ch.group) socket.addMembership(this.ch.group, this.nic.ip);
    return socket;
  }
  async start() {
    try {
      if (!this.tcp) {
        if (this.ch.loopback) await this.udpSocket(this.peer, true);
        this.sender = await this.udpSocket(this.local, !this.ch.loopback && this.rx);
        this.ready();
        return;
      }
      const client = tcpClient(this.ch);
      const serverEnd = client ? this.peer : this.local;
      const clientEnd = client ? this.local : this.peer;
      if (this.ch.loopback || !client) {
        this.stats.reason = '等待客户端连接';
        this.server = this.track(
          net.createServer((socket) => {
            if (this.closed || this.accepted || !match(clientEnd, socket.remoteAddress, socket.remotePort)) {
              socket.destroy();
              return;
            }
            this.accepted = this.track(socket);
            this.wire(socket, !client);
          }),
        );
        this.server.on('error', (e) => this.fail(e));
        await new Promise((resolve, reject) => {
          this.server.once('error', reject);
          this.server.listen({ host: serverEnd.ip, port: serverEnd.port, exclusive: true }, () => {
            this.server.off('error', reject);
            resolve();
          });
        });
      }
      if (!this.closed && (this.ch.loopback || client)) this.dial(clientEnd, serverEnd, client);
    } catch (err) {
      if (this.closed) return;
      this.fail(err);
      this.stop();
    }
  }
  dial(local, remote, isSender) {
    if (this.closed) return;
    this.stats.reason = '正在连接';
    const socket = this.track(new net.Socket());
    this.client = socket;
    socket.once('error', (err) => this.connectionError(err));
    socket.once('close', () => {
      if (this.closed) return;
      this.client = null;
      this.stats.running = false;
      this.stats.reason = '正在重连';
      this.retry = setTimeout(() => this.dial(local, remote, isSender), 1500);
    });
    socket.setTimeout(6000, () => socket.destroy(Object.assign(Error('连接超时'), { code: 'ETIMEDOUT' })));
    try {
      socket.connect(
        {
          host: remote.ip,
          port: remote.port,
          localAddress: local.ip || this.nic.ip,
          localPort: local.port || 0,
        },
        () => {
          socket.setTimeout(0);
          if (this.closed) {
            socket.destroy();
            return;
          }
          this.wire(socket, isSender);
        },
      );
    } catch (e) {
      socket.destroy(e);
    }
  }
  wire(socket, isSender) {
    socket.setNoDelay(true);
    socket.on('error', (err) => this.connectionError(err));
    if (!this.ch.loopback || isSender) this.sender = socket;
    socket.on('data', (buf) => {
      if (!this.ch.loopback || !isSender) this.receive(buf);
    });
    socket.once('close', () => {
      if (this.sender === socket) this.sender = null;
      if (this.accepted === socket) this.accepted = null;
      if (this.closed) return;
      if (!this.reported) this.connectionError(Error('TCP 连接已断开'));
      this.stats.running = false;
      clearTimeout(this.rxTimer);
      if (this.ch.loopback) {
        if (this.accepted) this.accepted.destroy();
        if (this.client) this.client.destroy();
      } else if (this.server) this.stats.reason = '等待客户端连接';
    });
    if (!this.ch.loopback || (this.accepted && this.client && !this.client.connecting)) this.ready();
  }
}

export class NetworkRuntime {
  models = new Map();
  queue = Promise.resolve();
  serial(action) {
    const work = this.queue.then(action);
    this.queue = work.catch(() => {});
    return work;
  }
  apply(id, config, nics, version, log) {
    return this.serial(async () => {
      const previous = this.models.get(id)?.ports || new Map();
      const ports = new Map();
      const pending = [];
      const errors = new Map();
      validateNetwork(config, nics, errors);
      for (const ch of config.channels) {
        if (!ch.enabled) continue;
        const key = JSON.stringify([
          ch.protocol,
          ch.type,
          ch.role,
          ch.local,
          ch.peer,
          ch.nic,
          ch.group,
          ch.loopback,
        ]);
        const old = previous.get(ch.id);
        const nic = nics.find((n) => n.key === ch.nic);
        const problem =
          errors.get(ch) ||
          (nic?.connected === false && '网卡 ' + nic.name + ' 未连接，请检查网络后重新应用配置');
        if (problem) {
          const item = new Transport(ch, nic, key, log);
          item.fail(Error(problem));
          ports.set(ch.id, item);
        } else if (old && old.key === key && !old.failed) {
          const timeoutChanged = old.ch.timeout !== ch.timeout;
          old.ch = ch;
          old.log = log;
          if (timeoutChanged) {
            old.timedOut = false;
            old.watchReceive();
          }
          ports.set(ch.id, old);
        } else {
          const item = new Transport(ch, nic, key, log);
          ports.set(ch.id, item);
          pending.push(item);
        }
      }
      for (const [key, item] of previous) if (ports.get(key) !== item) item.stop();
      this.models.set(id, { ports, version });
      await Promise.all(pending.map((item) => item.start()));
      return this.status(id);
    });
  }
  status(id) {
    const entry = this.models.get(id);
    return {
      version: entry?.version || '',
      channels: Array.from(entry?.ports.values() || [], (p) => p.snapshot()),
    };
  }
  send(id, channel, bytes) {
    const port = this.models.get(id)?.ports.get(channel);
    if (!port) throw Error('通道未启用');
    return port.send(bytes);
  }
  remove(id) {
    return this.serial(() => {
      for (const item of this.models.get(id)?.ports.values() || []) item.stop();
      this.models.delete(id);
    });
  }
  dispose() {
    return this.serial(() => {
      for (const { ports } of this.models.values()) for (const item of ports.values()) item.stop();
      this.models.clear();
    });
  }
}
export const transport = new NetworkRuntime();
