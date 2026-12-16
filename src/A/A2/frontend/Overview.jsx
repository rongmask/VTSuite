import React from 'react';
import { parseEndpoint } from '../shared/network.mjs';

export function Overview({ active, status, network, live, offline }) {
  const amount = (value, tcp = false) => (value == null ? '—' : value + (tcp ? ' B' : ' 包'));
  const runtime = status?.receivers || [];
  const meanings = {
    已停用: '配置已停用',
    等待中: '等待启动或等待数据',
    正常: '通信成功',
    异常: '通信故障',
  };
  const rows = active.channels.map((ch) => {
    const tcp = ch.protocol === 'TCP';
    const item = live?.channels.find((r) => r.id === ch.id);
    if (item || network.runtimeVersion || tcp) {
      const ready = item && !offline && live.version === network.runtimeVersion;
      const state = !ch.enabled ? '已停用' : ready ? item.state : '等待中';
      const reason = offline
        ? '暂无运行回报'
        : !network.runtimeVersion
          ? '请应用配置'
          : live?.version && live.version !== network.runtimeVersion
            ? '请刷新配置'
            : !ready
              ? '等待启动'
              : item.reason;
      const last = ready && Math.max(item.lastRx, item.lastTx);
      return (
        <tr key={ch.id}>
          <td>
            {ch.name}
            {tcp && ' · TCP ' + ch.role}
          </td>
          <td>{ch.enabled ? '已启用' : '已停用'}</td>
          <td>
            <span className="ae-run-state" data-state={state}>
              {state}
            </span>
            {state === '等待中' && <small className="ae-wait-note">{reason}</small>}
          </td>
          <td>{ready ? amount(tcp ? item.receivedBytes : item.received, tcp) : '—'}</td>
          <td>{ready ? amount(tcp ? item.sentBytes : item.sent, tcp) : '—'}</td>
          <td>{last ? new Date(last).toLocaleTimeString() : '—'}</td>
          <td className="ae-run-error">
            {ready && item.lastError ? '「' + (ch.name || ch.id) + '」' + item.lastError : '—'}
          </td>
        </tr>
      );
    }
    const stat = runtime.find((r) => (r.configurationId || r.channelId || r.id) === ch.id);
    const receives = ch.loopback || ch.type !== '发送';
    const count = stat?.receivedDatagrams ?? stat?.receivedPackets;
    const stamp = stat?.lastReceiveNs || stat?.lastPacketNs;
    const ms = stamp ? Number(stamp) / 1e6 : stat?.sampledAt || stat?.observedAt || 0;
    const receivePort = parseEndpoint(ch.loopback ? ch.peer : ch.local)?.port;
    const problems = [];
    if (stat?.running && !ch.enabled) problems.push('配置已停用，接收服务仍在运行');
    if (ch.enabled && stat?.lastError) problems.push(String(stat.lastError));
    if (stat?.running && receives && receivePort && stat.port != null && Number(stat.port) !== receivePort)
      problems.push('接收端口不一致（配置 ' + receivePort + '，实际 ' + stat.port + '）');
    if (stat?.running && receives && ch.timeout && ms && Date.now() - ms > ch.timeout)
      problems.push('接收超时（超过 ' + ch.timeout + ' 毫秒未收到数据）');
    const success = stat?.running && (Number(count) > 0 || Number(stat.sentPackets) > 0);
    const state = problems.length ? '异常' : !ch.enabled ? '已停用' : success ? '正常' : '等待中';
    const reason = !stat ? '请应用配置' : !stat.running ? '等待启动' : receives ? '等待接收数据' : '等待发送';
    return (
      <tr key={ch.id}>
        <td>
          {ch.name}
          {tcp && ' · TCP ' + ch.role}
        </td>
        <td>{ch.enabled ? '已启用' : '已停用'}</td>
        <td>
          <span className="ae-run-state" data-state={state}>
            {state}
          </span>
          {state === '等待中' && <small className="ae-wait-note">{reason}</small>}
        </td>
        <td>{amount(count)}</td>
        <td>{amount(stat?.sentPackets)}</td>
        <td>{ms ? new Date(ms).toLocaleTimeString() : '—'}</td>
        <td className="ae-run-error">
          {problems.length ? '「' + (ch.name || ch.id) + '」' + problems.join('；') : '—'}
        </td>
      </tr>
    );
  });
  return (
    <div className="ae-card">
      <h3>网络运行概览</h3>
      <div className="ae-run-legend" aria-label="运行状态说明">
        {Object.entries(meanings).map(([state, text]) => (
          <div key={state}>
            <span className="ae-run-state" data-state={state}>
              {state}
            </span>
            {text}
          </div>
        ))}
      </div>
      <div className="ae-table">
        <table>
          <thead>
            <tr>
              {['通道名称', '启用状态', '运行状态', '接收量', '发送量', '最近数据', '异常信息'].map((n) => (
                <th key={n}>{n}</th>
              ))}
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
      {rows.length ? (
        <p className="ae-help">UDP 按数据包数量（包）统计，TCP 按数据大小（字节）统计。</p>
      ) : (
        <p className="ae-empty">暂无已应用通道</p>
      )}
    </div>
  );
}
