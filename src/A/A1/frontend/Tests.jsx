import React, { useState } from 'react';
import { currentRecord, sorted, selectRecord } from '../../../interfaces/selection.mjs';
import { Title, Field } from '../../../common/components/forms.jsx';
import { today, dateTime } from '../../../common/date.mjs';
import { optionLabels, OptionManager } from './Options.jsx';

export function Tests({ data, library, run, setData }) {
  const model = data.model;
  const records = sorted(data.records);
  const current = currentRecord(model);
  const blank = () => ({
    taskName: '',
    date: today(),
    stage: '',
    category: '',
    location: '联调实验室',
    note: '',
    requestId: crypto.randomUUID(),
  });
  const [form, set] = useState(() => current || blank());
  const [history, show] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [query, filterQuery] = useState('');
  const [editing, manage] = useState(null);
  const original = records.find((r) => r.id === form.id);
  async function saveOptions(values) {
    const { options } = await library.call('env.options', {
      modelId: model.id,
      field: editing,
      previous: data.options[editing],
      values,
    });
    setData((prev) => ({ ...prev, options }));
    set((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(optionLabels)) {
        if (next[key] !== original?.[key] && !options[key].includes(next[key])) next[key] = '';
      }
      return next;
    });
    manage(null);
  }
  function dropdown(key) {
    const label = optionLabels[key];
    const list = data.options[key];
    const old = original?.[key];
    return (
      <div className="ae-choice">
        <div className="ae-row">
          <label htmlFor={'ae-' + key}>
            <span>
              测试{label}
              <em> *</em>
            </span>
          </label>
          <button type="button" className="ae-link" onClick={() => manage(key)}>
            管理{label}
          </button>
        </div>
        <select id={'ae-' + key} required value={form[key]} onChange={change(key)}>
          <option value="" disabled hidden>
            选择测试{label}
          </option>
          {old && !list.includes(old) && (
            <option hidden value={old}>
              {old}
            </option>
          )}
          {list.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
    );
  }
  const change = (key) => (e) => set({ ...form, [key]: e.target.value });
  const invalidRange = startDate && endDate && startDate > endDate;
  const keyword = query.trim().toLowerCase();
  const filtered = records.filter(
    (r) =>
      (!startDate || r.date >= startDate) &&
      (!endDate || r.date <= endDate) &&
      (!keyword ||
        [
          r.taskName,
          ...(r.taskNames || []),
          r.date,
          r.date.replaceAll('-', '/'),
          r.stage,
          r.category,
          r.location,
          r.note,
          dateTime(r.createdAt),
        ]
          .join(' ')
          .toLowerCase()
          .includes(keyword)),
  );
  function choose(record) {
    selectRecord(library, model.id, record);
    set(record);
    show(false);
  }
  function save(e) {
    e.preventDefault();
    run(async () => {
      const { record } = await library.call('env.test', { ...form, modelId: model.id, recordId: form.id });
      await library.refresh();
      choose(record);
    }, '测试任务已保存');
  }
  return (
    <>
      {editing && (
        <OptionManager
          field={editing}
          values={data.options[editing]}
          model={model}
          close={() => manage(null)}
          save={saveOptions}
        />
      )}
      <Title name="测试基本信息">
        <button onClick={() => show(!history)}>
          {history ? '返回基本信息' : '历史测试 · ' + records.length}
        </button>
        <button
          className="gh-blue"
          onClick={() => {
            set(blank());
            show(false);
          }}
        >
          ＋ 新建测试
        </button>
      </Title>
      {history ? (
        <div className="ae-card">
          <div className="ae-row ae-history-filter">
            <input
              type="date"
              aria-label="开始日期"
              title="开始日期"
              max={endDate}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span>至</span>
            <input
              type="date"
              aria-label="结束日期"
              title="结束日期"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <input
              type="search"
              aria-label="搜索测试基本信息"
              placeholder="搜索测试基本信息"
              value={query}
              onChange={(e) => filterQuery(e.target.value)}
            />
            <button
              onClick={() => {
                setStartDate('');
                setEndDate('');
                filterQuery('');
              }}
            >
              清空筛选
            </button>
          </div>
          {invalidRange && <p className="ae-error">结束日期不能早于开始日期</p>}
          <div className="ae-table">
            <table>
              <thead>
                <tr>
                  {['测试日期', '测试阶段', '测试类别', '测试任务', '测试位置', '创建时间', ''].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td>
                    <td>{r.stage}</td>
                    <td>{r.category}</td>
                    <td>{r.taskName || r.taskNames?.join('、') || '—'}</td>
                    <td>{r.location}</td>
                    <td>{dateTime(r.createdAt)}</td>
                    <td>
                      <button onClick={() => choose(r)}>查看</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filtered.length && <p className="ae-empty">没有符合条件的测试记录</p>}
        </div>
      ) : (
        <form className="ae-card ae-form" onSubmit={save}>
          <div className="ae-full ae-row">
            <h3>{form.id ? '测试任务' : '新建测试'}</h3>
            {form.id && <small>创建于 {dateTime(form.createdAt)}</small>}
          </div>
          <Field label="测试任务" wide optional={!!form.id && !original?.taskName}>
            <input
              required={!form.id || !!original?.taskName}
              maxLength={128}
              pattern=".*\S.*"
              placeholder="输入测试任务名称"
              value={form.taskName ?? ''}
              onChange={change('taskName')}
            />
          </Field>
          <Field label="测试日期">
            <input required type="date" value={form.date} onChange={change('date')} />
          </Field>
          {dropdown('stage')}
          {dropdown('category')}
          <Field label="测试位置">
            <input required maxLength={500} value={form.location} onChange={change('location')} />
          </Field>
          <Field label="备注" optional wide>
            <textarea
              rows={4}
              maxLength={4000}
              placeholder="可选"
              value={form.note}
              onChange={change('note')}
            />
          </Field>
          <div className="ae-full ae-actions">
            {current && !form.id && (
              <button type="button" onClick={() => choose(current)}>
                取消
              </button>
            )}
            <button className="gh-blue">{form.id ? '保存修改' : '保存测试'}</button>
          </div>
        </form>
      )}
    </>
  );
}
