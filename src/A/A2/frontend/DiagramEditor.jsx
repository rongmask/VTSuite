import React, { useState } from 'react';
import { diagramEnds, sameEnd, withEnds } from './channelDraft.mjs';
import { Endpoint } from './Channel.jsx';
import { addressError } from '../shared/network.mjs';

function DiagramField({ label, value, placeholder, apply }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  function reset() {
    setDraft(null);
    setError('');
  }
  function edit(raw) {
    setDraft(raw);
    const message = apply(raw.trim());
    setError(message || '');
  }
  return (
    <label>
      {label}
      <input
        value={draft ?? value}
        placeholder={placeholder}
        aria-invalid={!!error}
        onChange={(e) => {
          if (e.nativeEvent.isComposing) setDraft(e.target.value);
          else edit(e.target.value);
        }}
        onCompositionEnd={(e) => edit(e.currentTarget.value)}
        onBlur={reset}
        onKeyDown={(e) => {
          if (!e.nativeEvent.isComposing && e.key === 'Enter' && !error) e.currentTarget.blur();
        }}
      />
      {error && (
        <small className="ae-error" role="alert">
          {error}
        </small>
      )}
    </label>
  );
}

export function DiagramEditor({ link, update, config, nics, change, hostName }) {
  function editName(end, name) {
    if (!name) return '请填写设备名称';
    if (name === end.name) return;
    const used = (other) => other.trim() === name;
    if (
      used(hostName || '') ||
      config.nodes.some((n) => used(n.name)) ||
      config.channels.some((c) => !c.loopback && used(c.peerName)) ||
      config.diagramLinks.some((l) => diagramEnds(l).some((n) => used(n.name)))
    )
      return '已有同名设备';
    const rename = (n) => (n.name === end.name ? { ...n, name } : n);
    const positions = { ...config.positions };
    const oldKey = 'device:' + encodeURIComponent(end.name.trim());
    if (positions[oldKey]) {
      positions['device:' + encodeURIComponent(name)] = positions[oldKey];
      delete positions[oldKey];
    }
    change({
      positions,
      nodes: config.nodes.map(rename),
      channels: config.channels.map((c) =>
        !c.loopback && c.peerName === end.name ? { ...c, peerName: name } : c,
      ),
      diagramLinks: config.diagramLinks.map((l) => withEnds(l, rename(l.from), rename(l.to))),
    });
  }
  function editAddress(end, address) {
    if (address === end.address) return;
    const adapter = nics.find((n) => n.key === end.nic);
    const issue = addressError(address, adapter, false);
    if (issue) return issue;
    const next = { ...end, address };
    const from = end === link.from ? next : link.from,
      to = end === link.to ? next : link.to;
    if (config.diagramLinks.some((l) => l !== link && sameEnd(l.from, from) && sameEnd(l.to, to)))
      return '该连接已存在';
    change({
      diagramLinks: config.diagramLinks.map((l) => (l === link ? withEnds(l, from, to) : l)),
      nodes: config.nodes.filter((n) => !sameEnd(n, next)),
    });
  }
  return (
    <div className="ae-editor">
      <h4>通道信息</h4>
      <div className="ae-form ae-summary">
        <label>
          通道名称
          <input
            placeholder="自定义通道名称"
            value={link.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <label>
          通信协议
          <select
            value={link.protocol}
            onChange={(e) =>
              update({ protocol: e.target.value, type: e.target.value === 'TCP' ? link.type : '发送' })
            }
          >
            <option>UDP</option>
            <option>TCP</option>
          </select>
        </label>
        <label>
          通信方向
          <select value={link.type} onChange={(e) => update({ type: e.target.value })}>
            <option value="发送">单向</option>
            {link.protocol === 'TCP' && <option>双向</option>}
          </select>
        </label>
        {link.protocol === 'TCP' && (
          <label>
            连接发起方
            <select value={link.role} onChange={(e) => update({ role: e.target.value })}>
              <option value="客户端">{link.from.name}</option>
              <option value="服务端">{link.to.name}</option>
            </select>
          </label>
        )}
      </div>
      <div className="ae-ends">
        {diagramEnds(link).map((end, i) => (
          <Endpoint
            key={i}
            first={!i}
            both={link.type === '双向'}
            role={
              link.protocol === 'TCP' ? (!i ? link.role : link.role === '客户端' ? '服务端' : '客户端') : ''
            }
          >
            <DiagramField
              label="设备名称"
              value={end.name}
              placeholder="输入设备名称"
              apply={(name) => editName(end, name)}
            />
            <DiagramField
              label="通信地址"
              value={end.address}
              placeholder="例如 192.168.2.201:6001"
              apply={(address) => editAddress(end, address)}
            />
          </Endpoint>
        ))}
      </div>
      <div className="ae-diagram-note">此通道仅示意两台外部设备之间的通信，本机不参与收发或转发。</div>
    </div>
  );
}
