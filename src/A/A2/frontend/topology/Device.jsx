import React, { useEffect, useState } from 'react';
import { Position, Handle, useUpdateNodeInternals } from '@xyflow/react';
import { addressError } from '../../shared/network.mjs';

function InlinePort({ host, save, cancel }) {
  const [tx, setTx] = useState(!host);
  const [port, setPort] = useState('');
  return (
    <div
      className="ae-inline-port nodrag nopan nowheel"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') cancel();
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
          e.preventDefault();
          save(tx, port);
        }
      }}
    >
      <select
        aria-label="端口方向"
        value={tx ? '发送' : '接收'}
        onChange={(e) => setTx(e.target.value === '发送')}
      >
        <option>发送</option>
        <option>接收</option>
      </select>
      <input
        autoFocus
        aria-label="端口号"
        placeholder="端口号"
        inputMode="numeric"
        maxLength={5}
        value={port}
        onChange={(e) => setPort(e.target.value.replace(/[^0-9]/g, ''))}
      />
      <button aria-label="添加端口" title="添加端口" className="gh-blue" onClick={() => save(tx, port)}>
        ✓
      </button>
      <button aria-label="取消添加端口" title="取消" onClick={cancel}>
        ×
      </button>
    </div>
  );
}
function Device({ id, data }) {
  const [edit, setEdit] = useState(null);
  const ipError =
    edit && !data.host && edit.ip
      ? addressError(
          edit.ip.trim(),
          data.options.find((n) => n.key === edit.nic),
        )
      : '';
  const refresh = useUpdateNodeInternals();
  function begin(g) {
    data.cancelPort();
    setEdit({
      key: g.key,
      name: data.title,
      ip: g.address || '',
      nic: g.nic || '',
      ports: Object.fromEntries(g.rows.map((r) => [r.id, r.address.split(':')[1] || ''])),
    });
  }
  function commit(g) {
    if (data.commit(g, edit)) setEdit(null);
  }
  useEffect(() => {
    if (data.editRequest) begin(data.groups[0]);
  }, [data.editRequest]);
  React.useLayoutEffect(() => {
    refresh(id);
  }, [data, id, refresh, edit]);
  return (
    <div className={'ae-device ' + (data.host ? 'ae-server' : '')}>
      <strong>
        {data.title}
        {data.host && <small>本机</small>}
      </strong>
      {data.groups.map((g) => (
        <div
          className="ae-interface"
          key={g.key}
          onDoubleClick={(e) => {
            if (!e.target.closest('button,input,select')) begin(g);
          }}
        >
          {edit?.key === g.key ? (
            <div
              className="nodrag nowheel ae-nodeform"
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') commit(g);
                if (e.key === 'Escape') setEdit(null);
              }}
            >
              {!data.host && (
                <>
                  <input
                    aria-label="节点名称"
                    value={edit.name}
                    onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                  />
                  <input
                    aria-invalid={!!ipError}
                    aria-label="节点 IP"
                    placeholder="IP 地址"
                    value={edit.ip}
                    onChange={(e) => setEdit({ ...edit, ip: e.target.value })}
                  />
                  {ipError && <small className="ae-error">{ipError}</small>}
                  <select
                    aria-label="节点所属网段"
                    value={edit.nic}
                    onChange={(e) => setEdit({ ...edit, nic: e.target.value })}
                  >
                    <option value="">选择网段</option>
                    <option value="external">外部网段</option>
                    {data.options.map((n) => (
                      <option key={n.key} value={n.key}>
                        {n.label} · {n.ip}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {data.host && <span>{g.ip}</span>}
              {g.rows.map((r) => (
                <label key={r.id}>
                  {r.role}
                  {r.both ? '双向' : r.tx ? '发送' : '接收'}
                  <input
                    aria-label={(r.tx ? '发送' : '接收') + '端口'}
                    inputMode="numeric"
                    maxLength={5}
                    placeholder="端口号"
                    value={edit.ports[r.id]}
                    onChange={(e) => setEdit({ ...edit, ports: { ...edit.ports, [r.id]: e.target.value } })}
                  />
                </label>
              ))}
              <div className="ae-row">
                <button className="gh-blue" onClick={() => commit(g)}>
                  确定
                </button>
                <button onClick={() => setEdit(null)}>取消</button>
              </div>
            </div>
          ) : (
            <>
              <div className="ae-ifhead">
                <div>
                  <span>{g.ip}</span>
                  <small title={g.network}>{g.label}</small>
                </div>
                <button className="nodrag ae-link" onClick={() => begin(g)}>
                  编辑
                </button>
                <button className="nodrag ae-link" onClick={() => data.start(g)}>
                  ＋ 端口
                </button>
              </div>
              {data.adding === g.key && (
                <InlinePort host={data.host} save={data.savePort} cancel={data.cancelPort} />
              )}
              {g.rows.map((r) => (
                <div
                  key={r.id}
                  className={
                    'ae-port ' +
                    (r.tx ? 'outgoing ' : 'incoming ') +
                    (r.both ? 'both' : r.tx ? 'tx' : 'rx') +
                    (r.active ? ' active' : '')
                  }
                >
                  <Handle
                    type={r.tx ? 'source' : 'target'}
                    position={r.tx ? Position.Right : Position.Left}
                    id={r.id}
                    title={r.tx ? '拖至接收端口' : '接收端口'}
                  />
                  <button className="nodrag" onClick={r.open} onDoubleClick={() => begin(g)} title={r.info}>
                    {r.role && <small>TCP {r.role} · </small>}
                    {r.both ? '双向' : r.tx ? '发送' : '接收'} <b>{r.text}</b>
                  </button>
                  {r.drop && (
                    <button className="nodrag" title="移除未连接端口" onClick={r.drop}>
                      ×
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
export const types = { device: Device };
