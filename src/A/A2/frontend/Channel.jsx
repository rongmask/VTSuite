import React, { useState } from 'react';
import { canReceive, addressError, optionalPeer, tcpClient } from '../shared/network.mjs';

export function Endpoint({ first, both, role, tag, children }) {
  return (
    <section className="ae-endpoint">
      <h4>
        {both ? (first ? '收发端 A' : '收发端 B') : first ? '发送端信息' : '接收端信息'}
        {tag && <small>{tag}</small>}
        {role && <small>{role}</small>}
      </h4>
      <div className="ae-form">{children}</div>
    </section>
  );
}
export function Channel({ ch, nics, config, patch, hostName }) {
  const rx = ch.type === '接收',
    tcp = ch.protocol === 'TCP',
    both = ch.type === '双向';
  const hasAdvanced = !tcp || canReceive(ch);
  const [advanced, open] = useState(false);
  const edit = (k) => (e) => patch({ [k]: e.target.value });
  const localFields = (
    <>
      {' '}
      <label>
        所属网段
        <select
          value={ch.nic}
          onChange={(e) => {
            const nic = nics.find((n) => n.key === e.target.value);
            patch({
              nic: nic?.key || '',
              autoLocal: false,
              local: nic
                ? nic.ip +
                  (tcpClient(ch) && !ch.local.includes(':') ? '' : ':' + (ch.local.split(':')[1] || ''))
                : '',
            });
          }}
        >
          <option value="">请选择网卡</option>
          {nics.map((n) => (
            <option value={n.key} key={n.key}>
              {config.names[n.key] || n.name} · {n.ip}
            </option>
          ))}
        </select>
      </label>
      <label>
        {tcp && !tcpClient(ch) ? '本地监听地址' : '本地地址'}
        <input
          placeholder={
            tcpClient(ch)
              ? '可留空，自动分配端口'
              : ch.autoLocal
                ? '由原接口自动分配'
                : '例如 192.168.2.100:8001'
          }
          value={ch.local}
          onChange={(e) => {
            const ip = e.target.value.split(':')[0];
            const matches = nics.filter((n) => n.ip === ip);
            patch({
              local: e.target.value,
              autoLocal: false,
              ...(matches.length === 1 ? { nic: matches[0].key } : {}),
            });
          }}
        />
      </label>
    </>
  );
  const peerIssue = ch.loopback
    ? ''
    : addressError(
        ch.peer,
        nics.find((n) => n.key === ch.nic),
        optionalPeer(ch),
      );
  const peerFields = (
    <>
      {' '}
      <label>
        对端名称
        <input placeholder="例如 温度传感器" value={ch.peerName} onChange={edit('peerName')} />
      </label>
      <label>
        {tcpClient(ch) ? '服务端地址' : tcp ? '客户端地址（可选）' : '对端地址'}
        <input
          aria-invalid={!!peerIssue}
          value={ch.peer}
          placeholder="例如 192.168.2.201:6001"
          onChange={edit('peer')}
        />
        {peerIssue ? (
          <small className="ae-error" role="alert">
            {peerIssue}
          </small>
        ) : (
          optionalPeer(ch) && <small>可只填 IP，留空表示不限。</small>
        )}
      </label>
    </>
  );
  return (
    <div className="ae-editor">
      <div className="ae-row">
        <h4>通道信息</h4>
        <label className="ae-enable">
          <input
            type="checkbox"
            checked={ch.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
          />
          启用通道
        </label>
      </div>
      <div className="ae-form ae-summary">
        <label>
          通道名称
          <input placeholder="自定义通道名称" value={ch.name} onChange={edit('name')} />
        </label>
        <label>
          通信协议
          <select
            value={ch.protocol}
            onChange={(e) => {
              const protocol = e.target.value;
              patch(
                protocol === 'TCP'
                  ? { protocol, role: rx ? '服务端' : '客户端', autoLocal: false, group: '' }
                  : { protocol, role: undefined, type: ch.type === '双向' ? '发送' : ch.type },
              );
            }}
          >
            <option>UDP</option>
            <option>TCP</option>
          </select>
        </label>
        <label>
          通信方向
          <select
            value={ch.type}
            onChange={(e) =>
              patch({
                type: e.target.value,
                ...(e.target.value === '接收' && ch.source ? { source: undefined } : {}),
                autoLocal: false,
              })
            }
          >
            {!ch.loopback && <option>接收</option>}
            <option value="发送">{ch.loopback ? '单向' : '发送'}</option>
            {tcp && <option>双向</option>}
          </select>
        </label>

        {tcp && (
          <label>
            {ch.loopback ? (both ? '收发端 A 连接角色' : '发送端连接角色') : '本机连接角色'}
            <select value={ch.role} onChange={edit('role')}>
              <option>客户端</option>
              <option>服务端</option>
            </select>
          </label>
        )}
      </div>
      <div className="ae-ends">
        {[true, false].map((first) => {
          const local = first !== rx;
          const field = local ? 'local' : 'peer';
          const role = tcp ? (local ? ch.role : tcpClient(ch) ? '服务端' : '客户端') : '';
          return (
            <Endpoint
              key={field}
              first={first}
              both={both}
              tag={ch.loopback ? '本机回环' : local ? hostName + ' · 本机' : '对端'}
              role={role}
            >
              {ch.loopback ? (
                <>
                  <label>
                    回环地址<output>{ch[field].split(':')[0]}</output>
                  </label>
                  <label>
                    {both ? (first ? '端口 A' : '端口 B') : first ? '发送端口' : '接收端口'}
                    <input
                      inputMode="numeric"
                      maxLength={5}
                      placeholder="端口号"
                      value={ch[field].split(':')[1] || ''}
                      onChange={(e) =>
                        patch({
                          [field]: ch[field].split(':')[0] + ':' + e.target.value.replace(/[^0-9]/g, ''),
                        })
                      }
                    />
                  </label>
                </>
              ) : local ? (
                localFields
              ) : (
                peerFields
              )}
            </Endpoint>
          );
        })}
      </div>
      {hasAdvanced && advanced && (
        <div className="ae-form ae-extra">
          <>
            {!tcp && !ch.loopback && (
              <label>
                组播地址
                <input placeholder="选填" value={ch.group} onChange={edit('group')} />
              </label>
            )}
            {canReceive(ch) && (
              <label>
                接收超时（毫秒）
                <input
                  type="number"
                  min="0"
                  value={ch.timeout}
                  onChange={(e) => patch({ timeout: Number(e.target.value) })}
                />
                <small>0 表示不检查接收超时</small>
              </label>
            )}
          </>
        </div>
      )}
      {hasAdvanced && (
        <div className="ae-actions">
          <button onClick={() => open(!advanced)}>{advanced ? '收起' : '高级设置'}</button>
        </div>
      )}
    </div>
  );
}
