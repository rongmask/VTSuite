import React, { useState } from 'react';
import { SubnetHint } from './SubnetHint.jsx';

function HostName({ name, library, run }) {
  const [draft, edit] = useState(null);
  const value = draft?.value.trim();
  const unchanged = !value || value === draft?.previous;
  function save() {
    if (unchanged) return;
    run(async () => {
      await library.call('env.hostName', { name: value, previous: draft.previous });
      edit(null);
    }, '本机名称已保存');
  }
  return (
    <div className="ae-row ae-host">
      <span title="所有型号和用户共用">本机名称</span>
      {draft ? (
        <>
          <input
            autoFocus
            aria-label="本机名称"
            maxLength={64}
            placeholder="输入本机名称"
            value={draft.value}
            onChange={(e) => edit({ ...draft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') save();
              if (e.key === 'Escape') edit(null);
            }}
          />
          <button className="gh-blue" disabled={unchanged} onClick={save}>
            保存
          </button>
          <button onClick={() => edit(null)}>取消</button>
        </>
      ) : (
        <>
          <strong>{name}</strong>
          <button className="ae-link" onClick={() => edit({ value: name, previous: name })}>
            修改
          </button>
        </>
      )}
    </div>
  );
}

export function Adapters({
  data,
  library,
  run,
  nics,
  config,
  change,
  showDisconnected,
  setShowDisconnected,
}) {
  return (
    <section className="ae-card">
      <div className="ae-row">
        <h3>服务器网络信息</h3>
        <HostName name={data.hostName} library={library} run={run} />
      </div>
      <div className="ae-row ae-help">
        <span>首次使用网段前填写名称。网卡及地址由服务器读取。</span>
        <label className="ae-row" style={{ marginLeft: 'auto', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={showDisconnected}
            onChange={(e) => setShowDisconnected(e.target.checked)}
          />
          显示未连接网卡
        </label>
      </div>
      <div className="ae-table">
        <table className="ae-adapters">
          <thead>
            <tr>
              {['网段名称', '网卡名称', '本地 IP', '所属网段', '状态'].map((n) => (
                <th key={n}>{n}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {nics
              .filter((n) => showDisconnected || n.internal || n.connected !== false)
              .map((n) => (
                <tr key={n.key}>
                  <td>
                    <input
                      maxLength={64}
                      placeholder="自定义网段名称"
                      aria-invalid={
                        !config.names[n.key]?.trim() && config.channels.some((c) => c.nic === n.key)
                      }
                      value={config.names[n.key] || ''}
                      onChange={(e) => change({ names: { ...config.names, [n.key]: e.target.value } })}
                    />
                  </td>
                  <td>{n.name}</td>
                  <td>{n.ip}</td>
                  <td>
                    <SubnetHint network={n.network} />
                  </td>
                  <td>
                    <span className="ae-badge" data-muted={!n.internal && !n.connected}>
                      {n.internal
                        ? '本机回环'
                        : n.connected
                          ? '已连接'
                          : n.connected === false
                            ? '未连接'
                            : '状态未知'}
                    </span>
                  </td>
                </tr>
              ))}
            {showDisconnected &&
              data.disconnected?.map((name) => (
                <tr key={'down:' + name}>
                  <td>—</td>
                  <td>{name}</td>
                  <td>—</td>
                  <td>—</td>
                  <td>
                    <span className="ae-badge" data-muted="true">
                      未连接
                    </span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
