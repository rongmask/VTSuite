import React, { useEffect, useState } from 'react';
import { Input } from './controls.jsx';
import { api, labels } from './api.mjs';

export function Audit() {
  const empty = { keyword: '', start: '', end: '' };
  const [form, edit] = useState(empty),
    [filter, apply] = useState(empty);
  const [data, set] = useState({ audit: [], page: 1, pages: 1, total: 0 });
  const [busy, wait] = useState(false),
    [note, notify] = useState('');
  async function load(query, page = 1, clear = false) {
    wait(true);
    notify('');
    try {
      if (clear) await api('clearAudit', { confirm: true });
      const codes = Object.keys(labels).filter((k) => labels[k].includes(query.keyword.trim()));
      const result = await api('audit', { ...query, page, codes });
      set(result);
      apply(query);
    } catch (e) {
      notify(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    load(empty);
  }, []);
  const field = (k) => ({ value: form[k], onChange: (e) => edit({ ...form, [k]: e.target.value }) });
  return (
    <div className="box">
      <div className="actions">
        <h2>操作日志</h2>
        <button
          className="red"
          disabled={busy}
          onClick={() => {
            if (confirm('确定清空全部操作日志？包括筛选范围以外的本地记录，删除后无法恢复。')) {
              edit(empty);
              load(empty, 1, true);
            }
          }}
        >
          清空全部日志
        </button>
      </div>
      <form
        className="audit-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) load(form);
        }}
      >
        <Input title="开始日期" type="date" required={false} {...field('start')} />
        <Input title="结束日期" type="date" required={false} {...field('end')} />
        <Input
          title="关键词"
          required={false}
          placeholder="搜索账号、操作或对象"
          maxLength={100}
          {...field('keyword')}
        />
        <button className="primary" disabled={busy}>
          查询
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            edit(empty);
            load(empty);
          }}
        >
          清空筛选
        </button>
      </form>
      {note && (
        <p role="alert" className="ae-error">
          {note}
        </p>
      )}
      <div className="actions audit-pages">
        <span>共 {data.total} 条</span>
        <button disabled={busy || data.page === 1} onClick={() => load(filter, 1)}>
          首页
        </button>
        <button disabled={busy || data.page === 1} onClick={() => load(filter, data.page - 1)}>
          上一页
        </button>
        <span>
          第 {data.page} / {data.pages} 页
        </span>
        <button disabled={busy || data.page === data.pages} onClick={() => load(filter, data.page + 1)}>
          下一页
        </button>
        <button disabled={busy || data.page === data.pages} onClick={() => load(filter, data.pages)}>
          末页
        </button>
      </div>
      <table>
        <thead>
          <tr>
            {['时间', '账号', '操作', '对象'].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!data.audit.length && !note && (
            <tr>
              <td colSpan={4}>{busy ? '查询中…' : '暂无匹配的操作日志'}</td>
            </tr>
          )}
          {data.audit.map((r, i) => (
            <tr key={i}>
              <td>{new Date(r.time).toLocaleString()}</td>
              <td>{r.actor}</td>
              <td>{labels[r.action] || r.action}</td>
              <td>{r.target}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
