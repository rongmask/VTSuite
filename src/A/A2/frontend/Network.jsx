import React, { useEffect, useState, useMemo } from 'react';
import { id, blank, restoreEnds } from './channelDraft.mjs';
import { DiagramEditor } from './DiagramEditor.jsx';
import { MapEditor } from './topology/MapEditor.jsx';
import { Channel } from './Channel.jsx';
import { Overview } from './Overview.jsx';
import { Adapters } from './Adapters.jsx';
import { ChannelTable } from './ChannelTable.jsx';
import { ReactFlowProvider } from '@xyflow/react';
import { validateNetwork, parseEndpoint } from '../shared/network.mjs';

// A new channel fault gets its own deadline. Polling the same fault must not restart it.
function NetworkWarning({ children }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 10000);
    return () => clearTimeout(timer);
  }, []);
  return visible ? (
    <div className="ae-note ae-error" role="alert">
      {children}
    </div>
  ) : null;
}

export function Network({ data, library, model, run, status, page }) {
  const { network, nics } = data;
  const [showDisconnected, setShowDisconnected] = useState(false);
  const key = 'vt.networkDraft.' + model.id;
  const initial = network.saved || network.active;
  const [scratch, setScratch] = useState(() => JSON.parse(sessionStorage.getItem(key) || 'null'));
  const config = scratch?.value || initial;
  const [map, toggle] = useState(false);
  const panel = React.useRef(null);
  const [full, setFull] = useState(false);
  async function toggleFull() {
    if (full) {
      if (document.fullscreenElement === panel.current) await document.exitFullscreen();
      setFull(false);
    } else {
      const target = panel.current;
      try {
        await target.requestFullscreen();
      } catch {
        setFull(true);
      }
    }
  }
  useEffect(() => {
    const sync = () => setFull(!!panel.current && document.fullscreenElement === panel.current);
    const escape = (e) => {
      if (e.key !== 'Escape') return;
      if (panel.current && document.fullscreenElement === panel.current) {
        document.exitFullscreen().catch(sync);
      } else setFull(false);
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('keydown', escape, true);
    };
  }, []);
  useEffect(() => {
    if (page !== '通信配置') setFull(false);
  }, [page]);
  const [selected, select] = useState('');
  const [notice, warn] = useState('');
  const diagramLinks = config.diagramLinks || [];
  const diagram = diagramLinks.find((l) => l.id === selected);
  const ch = config.channels.find((c) => c.id === selected);
  const issues = useMemo(() => validateNetwork(config, nics), [config, nics]);
  const stale = scratch && scratch.revision !== network.revision;
  const change = (patch) => {
    const draft = { revision: scratch?.revision ?? network.revision, value: { ...config, ...patch } };
    sessionStorage.setItem(key, JSON.stringify(draft));
    setScratch(draft);
    warn('');
  };
  const reset = () => {
    sessionStorage.removeItem(key);
    setScratch(null);
    warn('');
    select('');
  };
  const patch = (id, props) =>
    change({ channels: config.channels.map((c) => (c.id === id ? { ...c, ...props } : c)) });
  function add(item, nodes = config.nodes) {
    change({ channels: [...config.channels, item], nodes });
    select(item.id);
  }
  function remove() {
    if (diagram) {
      const keep = diagramLinks.filter((l) => l.id !== selected);
      change({ diagramLinks: keep, nodes: restoreEnds(config, [diagram], keep, config.nodes) });
      select('');
      return;
    }
    if (!ch) return;
    const used = config.channels.find((c) => c.source === ch.id);
    if (used) return warn('「' + used.name + '」仍引用该通道，无法删除。');
    const remaining = config.channels.filter((c) => c.id !== ch.id);
    if (ch.loopback) {
      const localPorts = [...(config.localPorts || [])];
      for (const tx of [true, false]) {
        const address = tx ? ch.local : ch.peer;
        if (
          parseEndpoint(address) &&
          !localPorts.some((p) => p.address === address && p.tx === tx) &&
          !remaining.some((c) =>
            c.loopback
              ? (tx ? c.local : c.peer) === address
              : c.local === address && c.type === (tx ? '发送' : '接收'),
          )
        )
          localPorts.push({ id: id(), nic: ch.nic, address, tx });
      }
      change({ channels: remaining, localPorts });
      select('');
      return;
    }
    const keep =
      ch.peerName &&
      ch.peer &&
      !remaining.some((c) => c.peerName === ch.peerName && c.peer === ch.peer && c.type === ch.type);
    change({
      channels: remaining,
      ...(keep
        ? {
            nodes: [
              ...config.nodes,
              { id: id(), name: ch.peerName, address: ch.peer, nic: ch.nic, direction: ch.type },
            ],
          }
        : {}),
    });
    select('');
  }
  function save() {
    run(async () => {
      await library.call('env.save', { modelId: model.id, revision: network.revision, config });
      reset();
    }, '配置已保存');
  }
  function apply() {
    run(async () => {
      const result = await library.call('env.apply', { modelId: model.id, revision: network.revision });
      warn('');
      if (result.runtime) setLive(result.runtime);
    }, '已更新配置状态');
  }
  const [live, setLive] = useState(data.runtime);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    setLive(data.runtime);
    setOffline(false);
  }, [data]);
  useEffect(() => {
    if (!network.runtimeVersion && page !== '网络运行概览') return;
    let closed = false,
      timer;
    async function poll() {
      try {
        const result = await library.call('env.runtime', { modelId: model.id });
        if (!closed) {
          setLive(result.runtime);
          setOffline(false);
        }
      } catch {
        if (!closed) setOffline(true);
      }
      if (!closed) timer = setTimeout(poll, 1000);
    }
    poll();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [model.id, page, library, network.revision]);
  const pendingRuntime =
    network.active.channels.some((c) => c.enabled) && (!network.runtimeVersion || !live?.version);
  const faults =
    live?.version && live.version === network.runtimeVersion
      ? live.channels.filter(
          (r) => r.lastError && network.active.channels.some((c) => c.enabled && c.id === r.id),
        )
      : [];
  const failures = faults.filter((r) => r.startFailed);
  const channelName = (r) => network.active.channels.find((c) => c.id === r.id)?.name || r.id;
  const failedNames = failures.map((r) => '「' + channelName(r) + '」').join('、');
  const state = network.error
    ? '应用失败'
    : network.saved || pendingRuntime
      ? '待生效'
      : offline
        ? '状态未知'
        : live?.version && live.version !== network.runtimeVersion
          ? '请刷新配置'
          : failures.length
            ? null
            : '已生效';
  const editor = diagram ? (
    <DiagramEditor
      key={diagram.id}
      hostName={data.hostName}
      {...{ config, nics, change }}
      link={diagram}
      update={(props) =>
        change({ diagramLinks: diagramLinks.map((l) => (l === diagram ? { ...l, ...props } : l)) })
      }
    />
  ) : (
    ch && (
      <Channel
        hostName={data.hostName}
        key={ch.id}
        ch={ch}
        config={config}
        nics={nics}
        patch={(props) => patch(ch.id, props)}
        remove={remove}
      />
    )
  );
  return (
    <>
      <div className="ae-title">
        <h2>网络与转发配置</h2>
        {state && (
          <span className="ae-badge" data-error={!!network.error}>
            {state}
          </span>
        )}
        {failedNames && (
          <span className="ae-badge ae-start-error" data-muted="true" role="status">
            {failedNames}启动失败
          </span>
        )}
        {scratch && <button onClick={reset}>放弃草稿</button>}
        <button onClick={() => run(async () => {}, '已重新读取服务器配置')}>刷新</button>
        <button
          disabled={!scratch || !!stale || (page === '通信配置' && issues.length > 0)}
          onClick={() => (issues.length ? warn(issues.join('；')) : save())}
        >
          保存配置
        </button>
        {(network.saved || pendingRuntime || live?.channels.some((c) => c.lastError)) && (
          <button
            className="gh-blue"
            disabled={!!scratch || (page === '通信配置' && issues.length > 0)}
            onClick={() => (issues.length ? warn(issues.join('；')) : apply())}
          >
            应用配置
          </button>
        )}
      </div>
      {(notice || network.error || stale) && (
        <div className="ae-note ae-error">
          {stale ? '服务器配置已更新，当前草稿已过期，请放弃后重新编辑。' : notice || network.error}
        </div>
      )}
      {faults.map((r) => (
        <NetworkWarning key={JSON.stringify([model.id, live.version, r.id, r.lastError])}>
          「{channelName(r)}」{r.lastError}
        </NetworkWarning>
      ))}
      {page === '服务器网络信息' && (
        <Adapters {...{ data, library, run, nics, config, change, showDisconnected, setShowDisconnected }} />
      )}
      {page === '通信配置' && (
        <section ref={panel} className={'ae-card' + (full ? ' ae-expanded' : '')}>
          <div className="ae-row ae-view-switch">
            <h3>通信配置</h3>
            <button
              type="button"
              onClick={() => run(() => library.call('env.openNetworkLogs', { modelId: model.id }))}
            >
              查看日志
            </button>
            <div className="ae-switch">
              {['表格视图', '拓扑视图'].map((t, i) => (
                <button key={t} aria-pressed={map === !!i} onClick={() => toggle(!!i)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          {issues.length > 0 && (
            <div className="ae-config-errors" role="alert">
              <strong>通信配置待修正</strong>
              <ul>
                {issues.map((issue, i) => (
                  <li key={i}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
          {!map && (
            <div className="ae-row ae-tools" style={{ justifyContent: 'flex-end' }}>
              <button className="gh-blue" onClick={() => add(blank())}>
                ＋ 新增通道
              </button>
              <button className="ae-danger" disabled={!ch && !diagram} onClick={remove}>
                删除通道
              </button>
            </div>
          )}
          {map ? (
            <ReactFlowProvider>
              <MapEditor
                full={full}
                toggleFull={toggleFull}
                hostName={data.hostName}
                {...{ config, nics, change, select, selected, remove }}
              />
            </ReactFlowProvider>
          ) : (
            <ChannelTable {...{ config, diagramLinks, selected, select, patch }} />
          )}
          {editor}
        </section>
      )}
      {page === '网络运行概览' && (
        <Overview live={live} offline={offline} active={network.active} status={status} network={network} />
      )}
    </>
  );
}
