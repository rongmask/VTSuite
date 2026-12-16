import React from 'react';
import { optionalPeer, tcpClient } from '../shared/network.mjs';

function ChannelHead({ external = false }) {
  const labels = [
    '通道名称',
    '通信方向',
    '通信协议',
    external ? '本端地址' : '本地地址',
    '对端名称',
    '对端地址',
    '启用状态',
  ];
  return (
    <>
      <colgroup>
        {['20%', '10%', '13%', '18%', '12%', '18%', '9%'].map((width, i) => (
          <col key={i} style={{ width }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {labels.map((label) => (
            <th key={label} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
    </>
  );
}

export function ChannelTable({ config, diagramLinks, selected, select, patch }) {
  return (
    <div className="ae-table ae-channel-tables">
      <table aria-label="本机通道">
        <ChannelHead />
        <tbody>
          {config.channels.map((row) => (
            <tr
              key={row.id}
              className={selected === row.id ? 'ae-picked' : ''}
              onClick={() => select(row.id)}
            >
              <td>
                <button className="ae-link">{row.name || '待补充名称'}</button>
              </td>
              <td>{row.loopback ? '回环 · ' + (row.type === '双向' ? '双向' : '单向') : row.type}</td>
              <td>
                {row.protocol}
                {row.protocol === 'TCP' ? ' · ' + row.role : ''}
              </td>
              <td>{row.local || (tcpClient(row) || row.autoLocal ? '自动分配' : '待补充')}</td>
              <td>{row.peerName || '待补充'}</td>
              <td>{row.peer || (optionalPeer(row) ? '不限' : '待补充')}</td>
              <td>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    patch(row.id, { enabled: !row.enabled });
                  }}
                  aria-pressed={row.enabled}
                >
                  {row.enabled ? '已启用' : '已停用'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {diagramLinks.length > 0 && (
        <>
          <h3>非本机通道</h3>
          <table aria-label="非本机通道">
            <ChannelHead external />
            <tbody>
              {diagramLinks.map((link) => (
                <tr
                  key={link.id}
                  className={link.id === selected ? 'ae-picked' : ''}
                  onClick={() => select(link.id)}
                >
                  <td>
                    <button className="ae-link">{link.name || '示意通道'}</button>
                  </td>
                  <td>{link.type === '双向' ? '双向' : '发送'}</td>
                  <td>
                    {link.protocol}
                    {link.protocol === 'TCP' ? ' · ' + link.role : ''}
                  </td>
                  <td>
                    {link.from.address || '不限'}
                    <small>{link.from.name}</small>
                  </td>
                  <td>{link.to.name}</td>
                  <td>{link.to.address || '不限'}</td>
                  <td>
                    <span className="ae-diagram-status">仅示意</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {!config.channels.length && !diagramLinks.length && (
        <p className="ae-empty">暂无通道，可在表格或拓扑图中新增。</p>
      )}
    </div>
  );
}
