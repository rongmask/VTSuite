import React, { useEffect, useState } from 'react';
import { id, blank, diagramEnds, sameEnd, restoreEnds, withEnds } from '../channelDraft.mjs';
import { types } from './Device.jsx';
import { edgeTypes } from './Edges.jsx';
import { ReactFlow, Controls, Background, MarkerType, useReactFlow, applyNodeChanges } from '@xyflow/react';
import {
  addressError,
  inSubnet,
  parseEndpoint,
  optionalPeer,
  tcpClient,
  loopError,
} from '../../shared/network.mjs';

export function MapEditor({ full, toggleFull, config, nics, change, select, selected, hostName, remove }) {
  const flow = useReactFlow();
  const [picked, pick] = useState('');
  const [request, requestEdit] = useState(null);
  const [creating, create] = useState(false);
  const canvas = React.useRef(null);
  const chooseNode = (key) => {
    pick(key);
    select('');
    canvas.current?.focus({ preventScroll: true });
  };
  const chooseEdge = (key) => {
    pick('');
    select(key);
    canvas.current?.focus({ preventScroll: true });
  };
  const [draft, set] = useState({ name: '', address: '', direction: '接收' });
  const [warning, warn] = useState('');
  const [extraNic, focusNic] = useState('');
  const [adding, start] = useState(null);
  const { names, channels, positions, nodes, localPorts = [], diagramLinks = [] } = config;
  const list = [],
    links = [],
    peers = new Map(),
    ports = new Map(),
    local = new Map();
  const options = nics.map((n) => ({ ...n, label: names[n.key] || n.name }));
  const external = { key: 'external', name: '外部网段', network: '外部网段' };
  const peerNics = new Map([...nics, external].map((n) => [n.key, n]));
  const nicById = new Map(nics.map((n) => [n.key, n]));
  function group(map, key, ip, nic) {
    if (!map.has(key))
      map.set(key, {
        key,
        ip,
        label: nic ? names[nic.key] || nic.name : '未指定网段',
        network: nic?.network,
        rows: [],
      });
    return map.get(key);
  }
  function hostGroup(key) {
    const nic = nicById.get(key);
    return group(local, key, nic?.ip || '待选择网卡', nic);
  }
  function row(g, tx, text, ch, pending, details) {
    const tcp = ch?.protocol === 'TCP';
    const both = tcp && ch.type === '双向';
    const role = tcp
      ? details.host && !(ch.loopback && !tx)
        ? ch.role
        : tcpClient(ch)
          ? '服务端'
          : '客户端'
      : '';
    const key = (tcp ? 'TCP:' + role + ':' : '') + (both ? 'both:' : tx ? 'tx:' : 'rx:') + text;
    const handle = encodeURIComponent(JSON.stringify([g.key, key]));
    let r = g.rows.find((r) => r.id === handle);
    if (!r) {
      r = {
        id: handle,
        tx,
        text,
        role,
        both,
        optional: ch && !ch.loopback ? (details.host ? tcpClient(ch) : optionalPeer(ch)) : false,
        info: '',
        ...details,
      };
      g.rows.push(r);
      ports.set(r.id, r);
    }
    if (ch) {
      (r.channelIds ??= []).push(ch.id);
      r.info += (r.info ? '、' : '') + (ch.name || '未命名通道');
      if (!r.open || ch.id === selected) r.open = () => chooseEdge(ch.id);
      if (ch.id === selected) r.active = true;
    }
    if (pending) {
      r.pending = pending.id;
      r.drop = () =>
        change(
          details.host
            ? { localPorts: localPorts.filter((p) => p.id !== pending.id) }
            : { nodes: nodes.filter((p) => p.id !== pending.id) },
        );
    }
    return r;
  }
  function peerPort(name, address, tx, ch, pending) {
    const [ip, port] = (address || '').split(':');
    const key = 'device:' + encodeURIComponent(name.trim() || ip || ch?.id || pending.id);
    if (!peers.has(key))
      peers.set(key, {
        title: name || '待补充名称',
        groups: new Map(),
        legacy: ch?.nodeId || pending?.id || 'peer:' + ch.id,
      });
    const peer = peers.get(key);
    const match = channels.find((c) => c.peerName === name && c.peer.split(':')[0] === ip);
    const nic = peerNics.get(ch?.nic || pending?.nic || match?.nic || extraNic || [...local.keys()][0]);
    const g = group(
      peer.groups,
      'peer:' + JSON.stringify([key, ip, nic?.key || '']),
      ip || (ch && optionalPeer(ch) ? '对端地址不限' : '待填地址'),
      nic,
    );
    g.nic = nic?.key;
    g.address = ip;
    if (pending && !port) {
      g.stub = pending.id;
      return;
    }
    return [
      key,
      row(g, tx, port || (ch && optionalPeer(ch) ? '不限' : '待填'), ch, pending, {
        name,
        address,
        nic: nic?.key,
      }),
    ];
  }
  function hostPort(nic, address, tx, ch, pending) {
    const [ip, port] = (address || '').split(':');
    const text =
      (ip && ip !== nicById.get(nic)?.ip ? ip + ':' : '') +
      (port || (ch?.autoLocal || (ch && tcpClient(ch)) ? '自动' : '待填'));
    return row(hostGroup(nic), tx, text, ch, pending, { host: true, nic, address });
  }
  const sorted = [...channels].sort((a, b) => a.peerName.localeCompare(b.peerName, 'zh-CN'));
  const lanes = new Map();
  for (const ch of sorted) {
    const rx = ch.type === '接收';
    const [key, p] = ch.loopback
      ? ['host', hostPort(ch.nic, ch.peer, false, ch)]
      : peerPort(ch.peerName, ch.peer, rx, ch);
    const h = hostPort(ch.nic, ch.local, !rx, ch);
    const stroke = ch.id === selected ? '#225de5' : ch.enabled ? '#148676' : '#8194ae';
    const side = key + (rx ? ':in' : ':out');
    const lane = lanes.get(side) || 0;
    lanes.set(side, lane + 1);
    links.push({
      id: ch.id,
      type: 'directional',
      data: { lane },
      source: rx ? key : 'host',
      target: rx ? 'host' : key,
      sourceHandle: rx ? p.id : h.id,
      targetHandle: rx ? h.id : p.id,
      label: ch.name || '待填通道名称',
      style: { stroke, strokeWidth: ch.id === selected ? 2.8 : 1.8 },
      markerStart:
        ch.type === '双向'
          ? { type: MarkerType.ArrowClosed, color: stroke, width: 17, height: 17 }
          : undefined,
      markerEnd: { type: MarkerType.ArrowClosed, color: stroke, width: 17, height: 17 },
      labelStyle: { fontSize: 12, fill: '#203756' },
      labelBgPadding: [6, 4],
      labelBgBorderRadius: 4,
    });
  }
  for (const link of diagramLinks) {
    const endPort = (end, tx) =>
      peerPort(end.name, end.address, tx, {
        ...link,
        nic: end.nic,
        role: tx ? (link.role === '客户端' ? '服务端' : '客户端') : link.role,
      });
    const [source, from] = endPort(link.from, true);
    const [target, to] = endPort(link.to, false);
    const stroke = selected === link.id ? '#225de5' : '#647b99';
    const arrow = { type: MarkerType.ArrowClosed, color: stroke, width: 17, height: 17 };
    const lane = lanes.get('diagram') || 0;
    lanes.set('diagram', lane + 1);
    links.push({
      id: link.id,
      type: 'directional',
      source,
      target,
      sourceHandle: from.id,
      targetHandle: to.id,
      label: link.name || '示意通道',
      data: { diagram: true, lane },
      style: { stroke, strokeWidth: selected === link.id ? 2.6 : 1.8, strokeDasharray: '6 4' },
      markerStart: link.type === '双向' ? arrow : undefined,
      markerEnd: arrow,
      labelStyle: { fontSize: 12, fill: '#203756' },
      labelBgPadding: [6, 4],
    });
  }
  for (const p of nodes) peerPort(p.name, p.address, p.direction === '接收', null, p);
  for (const p of localPorts) hostPort(p.nic, p.address, p.tx, null, p);
  if (nicById.has(extraNic)) hostGroup(extraNic);
  if (!local.size && nics.length) hostGroup((nics.find((n) => n.internal) || nics[0]).key);
  function device(key, title, map, y, legacy, x) {
    const host = key === 'host';
    const groups = [...map.values()];
    const data = {
      title,
      groups,
      host,
      options,
      editRequest: request?.key === key ? request : null,
      commit: (g, edit) => commit(key, g, edit),
      adding: adding?.device === key ? adding.group : null,
      savePort: addPort,
      cancelPort: () => {
        start(null);
        warn('');
      },
      start: (g) => {
        warn('');
        start({
          device: key,
          group: g.key,
          host,
          name: title,
          nic: host ? g.key : g.nic,
          ip: host ? nicById.get(g.key)?.ip : g.address,
        });
      },
    };
    const prev = positions[legacy];
    list.push({
      id: key,
      type: 'device',
      className: picked === key ? 'ae-picked' : '',
      position: positions[key] || { x, y: prev?.x < 300 ? Math.max(y, prev.y) : y },
      data,
    });
    return list.at(-1).position.y + 76 + groups.reduce((sum, g) => sum + 65 + g.rows.length * 32, 0);
  }
  let leftY = 0,
    rightY = 0;
  for (const [key, p] of peers) {
    const rows = [...p.groups.values()].flatMap((g) => g.rows);
    const primary = rows.find((r) => r.channelIds?.length) || rows[0];
    if (primary && !primary.tx) rightY = device(key, p.title, p.groups, rightY, p.legacy, 980);
    else leftY = device(key, p.title, p.groups, leftY, p.legacy, 0);
  }
  device('host', hostName || '服务器', local, 0, undefined, 490);
  function commit(key, g, edit) {
    const host = key === 'host',
      name = edit.name.trim(),
      ip = edit.ip.trim();
    const nic = peerNics.get(edit.nic);
    if (
      !host &&
      edit.nic === 'external' &&
      g.rows.some((r) => r.channelIds?.some((cid) => channels.some((c) => c.id === cid)))
    )
      return warn('与本机通信的端口需要选择本机网卡');
    if (
      !host &&
      (!name ||
        !nic ||
        (!ip && (g.stub || g.rows.some((r) => !r.optional || edit.ports[r.id]))) ||
        (ip && (!parseEndpoint(ip, true) || ip.includes(':'))))
    )
      return warn('请检查节点名称、IP 和网段');
    const ipIssue = !host && ip && addressError(ip, nic);
    if (ipIssue) return warn(ipIssue);
    const newKey = host ? key : 'device:' + encodeURIComponent(name);
    if (newKey !== key && peers.has(newKey)) return warn('已有同名设备');
    const loopTargets = new Map();
    const byCh = new Map(),
      byNode = new Map(),
      seen = new Set();
    for (const r of g.rows) {
      const num = edit.ports[r.id].trim();
      const addr = host ? r.address.split(':')[0] || g.ip : ip;
      if ((num && !parseEndpoint(addr + ':' + num)) || (!num && !r.optional && !(host && r.text === '自动')))
        return warn('请填写有效端口（1–65535）');
      const address = num ? addr + ':' + Number(num) : host ? '' : addr;
      const portKey = (r.role ? 'TCP' : 'UDP') + '|' + r.tx + '|' + address;
      if (seen.has(portKey)) return warn('端口重复');
      seen.add(portKey);
      for (const cid of r.channelIds || []) {
        if (host && !r.tx && channels.some((c) => c.id === cid && c.loopback)) loopTargets.set(cid, address);
        else byCh.set(cid, address);
      }
      if (r.pending) byNode.set(r.pending, address);
    }
    if (g.stub) byNode.set(g.stub, ip);
    const peer = peers.get(key);
    const affected = peer ? [...peer.groups.values()].flatMap((v) => v.rows) : [];
    const related = new Set(affected.flatMap((r) => r.channelIds || []));
    const pending = new Set(
      [...affected.map((r) => r.pending), ...[...(peer?.groups.values() || [])].map((v) => v.stub)].filter(
        Boolean,
      ),
    );
    function updateEnd(link, end) {
      if (host || peer?.title !== end.name) return end;
      if (!byCh.has(link.id)) return { ...end, name };
      return { ...end, name, nic: nic.key, address: byCh.get(link.id) };
    }
    const patch = {
      diagramLinks: diagramLinks.map((link) =>
        withEnds(link, updateEnd(link, link.from), updateEnd(link, link.to)),
      ),
      channels: channels.map((c) => {
        if (host && c.loopback)
          return { ...c, local: byCh.get(c.id) ?? c.local, peer: loopTargets.get(c.id) ?? c.peer };
        if (!byCh.has(c.id)) return related.has(c.id) ? { ...c, peerName: name } : c;
        if (host) return { ...c, local: byCh.get(c.id), autoLocal: !byCh.get(c.id) && c.autoLocal };
        return {
          ...c,
          peerName: name,
          peer: byCh.get(c.id),
          nic: nic.key,
          local:
            c.nic === nic.key || !c.local || c.local.startsWith('0.0.0.0:')
              ? c.local
              : nic.ip + ':' + (c.local.split(':')[1] || ''),
        };
      }),
      nodes: nodes.map((n) =>
        byNode.has(n.id)
          ? { ...n, name, address: byNode.get(n.id), nic: nic.key }
          : pending.has(n.id)
            ? { ...n, name }
            : n,
      ),
      localPorts: localPorts.map((n) => (byNode.has(n.id) ? { ...n, address: byNode.get(n.id) } : n)),
    };
    if (newKey !== key && positions[key]) {
      patch.positions = { ...positions, [newKey]: positions[key] };
      delete patch.positions[key];
    }
    change(patch);
    warn('');
    requestEdit(null);
    pick(newKey);
    return true;
  }
  function deleteNode() {
    const p = peers.get(picked);
    if (!p) return;
    const groups = [...p.groups.values()],
      rows = groups.flatMap((g) => g.rows);
    const ids = new Set(rows.flatMap((r) => r.channelIds || []));
    const pending = new Set([...rows.map((r) => r.pending), ...groups.map((g) => g.stub)].filter(Boolean));
    if (channels.some((c) => !ids.has(c.id) && ids.has(c.source)))
      return warn('已有转发通道引用此节点，无法删除');
    if (ids.size && !window.confirm('删除「' + p.title + '」及关联的 ' + ids.size + ' 条通道？')) return;
    const pos = { ...positions };
    delete pos[picked];
    change({
      positions: pos,
      diagramLinks: diagramLinks.filter((c) => !ids.has(c.id)),
      channels: channels.filter((c) => !ids.has(c.id)),
      nodes: restoreEnds(
        config,
        diagramLinks.filter((c) => ids.has(c.id)),
        diagramLinks.filter((c) => !ids.has(c.id)),
        nodes.filter((n) => !pending.has(n.id)),
        p.title,
      ),
    });
    pick('');
    select('');
    start(null);
    warn('');
  }
  const [objects, update] = useState(list);
  useEffect(() => update(list), [config, nics, extraNic, selected, hostName, request, picked, adding]);
  useEffect(() => {
    const frame = setTimeout(() => flow.fitView({ padding: 0.22, maxZoom: 1.15 }), 120);
    return () => clearTimeout(frame);
  }, [list.length, extraNic, nodes.length, localPorts.length, channels.length, full, full && !!selected]);
  function append(p) {
    if (!p.name.trim() || !p.address || !parseEndpoint(p.address, true))
      return warn('请填写设备名称和有效的 IP 地址，端口可选');
    if (!p.nic) {
      const ip = p.address.split(':')[0];
      const matches = nics.filter((n) => inSubnet(ip, n.network));
      if (matches.length > 1) return warn('无法唯一匹配网段，请在上方选择网段');
      p = { ...p, nic: matches[0]?.key || 'external' };
    }
    const addrIssue = addressError(p.address, nicById.get(p.nic));
    if (addrIssue) return warn(addrIssue);
    if (
      !p.address.includes(':') &&
      (nodes.some((n) => n.name === p.name && n.address.split(':')[0] === p.address) ||
        channels.some((c) => c.peerName === p.name && c.peer.split(':')[0] === p.address))
    )
      return warn('该节点已存在');
    if (
      diagramLinks.some((link) => diagramEnds(link).some((end) => sameEnd(end, p))) ||
      nodes.some((n) => n.name === p.name && n.address === p.address && n.direction === p.direction) ||
      channels.some((c) => c.peerName === p.name && c.peer === p.address && c.type === p.direction)
    )
      return warn('该设备已有此端口');
    const rest = nodes.filter(
      (n) => !(n.name === p.name && n.address === p.address.split(':')[0] && p.address.includes(':')),
    );
    change({ nodes: [...rest, { ...p, id: id() }] });
    create(false);
    pick('device:' + encodeURIComponent(p.name));
    select('');
    warn('');
    start(null);
    set({ ...draft, name: '', address: '' });
  }
  function addPort(tx, port) {
    const { ip, nic, name, host } = adding;
    const address = ip + ':' + Number(port);
    if (!ip || !parseEndpoint(address)) return warn('请确认 IP 地址和端口（1–65535）');
    if (!host) return append({ name, nic, address, direction: tx ? '接收' : '发送' });
    if (
      localPorts.some((p) => p.address === address && p.tx === tx) ||
      channels.some((c) =>
        c.loopback
          ? (tx ? c.local : c.peer) === address
          : c.local === address && c.type === (tx ? '发送' : '接收'),
      )
    )
      return warn('本机已有此端口');
    change({ localPorts: [...localPorts, { id: id(), nic, address, tx }] });
    start(null);
    warn('');
  }
  function connect({ source, target, sourceHandle, targetHandle }) {
    const rx = target === 'host';
    const h = ports.get(rx ? targetHandle : sourceHandle),
      p = ports.get(rx ? sourceHandle : targetHandle);
    if (source === 'host' && rx) {
      const sender = p,
        receiver = h;
      const nic = sender?.nic === receiver?.nic ? nicById.get(sender?.nic) : null;
      const a = parseEndpoint(sender?.address),
        b = parseEndpoint(receiver?.address);
      const problem = loopError(nic, a, b);
      if (problem) return warn(problem);
      const tcp = !!(sender.role || receiver.role);
      const protocol = tcp ? 'TCP' : 'UDP';
      if (
        channels.some(
          (c) =>
            c.loopback &&
            c.protocol === protocol &&
            c.local === sender.address &&
            c.peer === receiver.address,
        )
      )
        return warn('该回环连接已存在');
      const ch = {
        ...blank(),
        loopback: true,
        type: '发送',
        protocol,
        nic: nic.key,
        ...(tcp ? { role: sender.role || (receiver.role === '客户端' ? '服务端' : '客户端') } : {}),
        name: '本机回环 ' + a.port + ' / ' + b.port,
        local: sender.address,
        peer: receiver.address,
        peerName: '本机回环',
      };
      change({
        channels: [...channels, ch],
        localPorts: localPorts.filter((n) => n.id !== sender.pending && n.id !== receiver.pending),
      });
      chooseEdge(ch.id);
      warn('');
      start(null);
      return;
    }
    if (source !== 'host' && !rx && h && p) {
      if (source === target) return warn('请选择两个不同的设备');
      const endpoint = (r, direction) => ({
        name: r.name,
        address: r.address,
        nic: r.nic || 'external',
        direction,
      });
      const from = endpoint(h, '接收'),
        to = endpoint(p, '发送');
      if (diagramLinks.some((l) => sameEnd(l.from, from) && sameEnd(l.to, to))) return warn('该连接已存在');
      const link = {
        id: id(),
        name: from.name + ' → ' + to.name,
        from,
        to,
        protocol: h.role || p.role ? 'TCP' : 'UDP',
        role: h.role || (p.role === '客户端' ? '服务端' : '客户端'),
        type: '发送',
      };
      change({
        diagramLinks: [...diagramLinks, link],
        nodes: nodes.filter((n) => n.id !== h.pending && n.id !== p.pending),
      });
      chooseEdge(link.id);
      warn('');
      start(null);
      return;
    }
    if ((source === 'host') === rx || !h?.host || !p || p.host || !nicById.has(h.nic))
      return warn('请连接不同设备的发送端口和接收端口');
    const addrIssue = addressError(p.address, nicById.get(h.nic));
    if (addrIssue) return warn(addrIssue);
    if (p.nic && p.nic !== h.nic) return warn('请选择与本机端口相同的网段');
    const protocol = h.role || p.role ? 'TCP' : 'UDP';
    const role = h.role || (p.role === '客户端' ? '服务端' : '客户端');
    const type = rx ? '接收' : '发送';
    if (
      channels.some(
        (c) =>
          c.protocol === protocol &&
          c.nic === h.nic &&
          c.local === h.address &&
          c.peer === p.address &&
          c.type === type,
      )
    )
      return warn('该连接已存在');
    const ch = {
      ...blank(),
      protocol,
      ...(protocol === 'TCP' ? { role } : {}),
      type,
      nic: h.nic,
      local: h.address,
      peerName: p.name,
      peer: p.address,
    };
    change({
      channels: [...channels, ch],
      nodes: nodes.filter((n) => n.id !== p.pending),
      localPorts: localPorts.filter((n) => n.id !== h.pending),
    });
    chooseEdge(ch.id);
    warn('');
    start(null);
  }
  return (
    <>
      <div className="ae-row ae-tools">
        <strong>网段</strong>
        <select aria-label="显示服务器网卡" value={extraNic} onChange={(e) => focusNic(e.target.value)}>
          <option value="">按 IP 自动匹配</option>
          <option value="external">外部网段</option>
          {nics.map((n) => (
            <option key={n.key} value={n.key}>
              {names[n.key] || n.name} · {n.network} · {n.ip}
            </option>
          ))}
        </select>
        <button
          onClick={() => {
            create(!creating);
            start(null);
            warn('');
          }}
        >
          ＋ 新增节点
        </button>
        <button disabled={!peers.has(picked)} onClick={() => requestEdit({ key: picked })}>
          编辑节点
        </button>
        <button disabled={!peers.has(picked)} className="ae-danger" onClick={deleteNode}>
          删除节点
        </button>
        <button onClick={() => flow.fitView({ padding: 0.22 })}>适应画布</button>
        <button className="ae-fullscreen" onClick={toggleFull} aria-pressed={full}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path
              d={
                full
                  ? 'M2 7H7V2 M13 2V7H18 M18 13H13V18 M7 18V13H2'
                  : 'M2 7V2H7 M13 2H18V7 M18 13V18H13 M7 18H2V13'
              }
            />
          </svg>
          {full ? '退出全屏' : '全屏编辑'}
        </button>
      </div>
      {creating && (
        <div className="ae-row ae-addnode">
          <select
            aria-label="对端角色"
            value={draft.direction}
            onChange={(e) => set({ ...draft, direction: e.target.value })}
          >
            <option value="接收">来源设备</option>
            <option value="发送">目标设备</option>
          </select>
          <input
            placeholder="对端名称"
            value={draft.name}
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
          <input
            placeholder="IP 地址（端口可选）"
            value={draft.address}
            onChange={(e) => set({ ...draft, address: e.target.value })}
          />
          <button
            onClick={() => {
              append({
                ...draft,
                name: draft.name.trim(),
                address: draft.address.trim(),
                nic: extraNic,
              });
            }}
          >
            添加节点
          </button>
          <button
            onClick={() => {
              create(false);
              warn('');
            }}
          >
            取消
          </button>
        </div>
      )}
      {warning && <p className="ae-error">{warning}</p>}
      <div
        className="ae-map"
        tabIndex={0}
        ref={canvas}
        onKeyDown={(e) => {
          if (
            e.key !== 'Delete' ||
            e.repeat ||
            e.target.closest('input,textarea,select,[contenteditable=true]')
          )
            return;
          e.preventDefault();
          if (selected) remove();
          else deleteNode();
        }}
      >
        <ReactFlow
          nodeTypes={types}
          edgeTypes={edgeTypes}
          nodes={objects}
          edges={links}
          fitView
          fitViewOptions={{ padding: 0.22, maxZoom: 1.15 }}
          minZoom={0.15}
          maxZoom={2}
          deleteKeyCode={null}
          onNodesChange={(changes) => update((old) => applyNodeChanges(changes, old))}
          onConnect={connect}
          onEdgeClick={(_, edge) => chooseEdge(edge.id)}
          onPaneClick={() => {
            pick('');
            select('');
          }}
          onNodeClick={(e, n) => {
            if (!e.target.closest('button,input,select,.react-flow__handle,.ae-nodeform')) chooseNode(n.id);
          }}
          onNodeDragStop={(_, n) => change({ positions: { ...positions, [n.id]: n.position } })}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </>
  );
}
