import React, { useEffect, useState, useRef } from 'react';

export const optionLabels = { stage: '阶段', category: '类别' };
export function OptionManager({ field, values, model, close, save }) {
  const dialog = useRef(null);
  const drag = useRef(null);
  const label = optionLabels[field];
  const [rows, update] = useState(() => values.map((name) => ({ id: crypto.randomUUID(), name })));
  const [error, fail] = useState('');
  const [saving, busy] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  function move(from, to) {
    if (from == null || from === to) return;
    const next = [...rows];
    next.splice(to, 0, next.splice(from, 1)[0]);
    update(next);
  }
  async function submit(e) {
    e.preventDefault();
    const names = rows.map((r) => r.name.trim());
    if (names.includes('')) return fail('请输入名称');
    if (new Set(names).size !== names.length) return fail('名称重复');
    busy(true);
    try {
      await save(names);
    } catch (err) {
      fail(err.message);
      busy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="ae-options ae-card"
      aria-labelledby="ae-options-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="ae-row">
          <h3 id="ae-options-title">测试{label}管理</h3>
          <small>
            {model.code} · {model.name}
          </small>
        </div>
        <fieldset disabled={saving}>
          <div className="ae-list">
            {rows.map((row, i) => (
              <div
                key={row.id}
                className="ae-option"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  move(drag.current, i);
                  drag.current = null;
                }}
              >
                <span
                  draggable
                  title="拖动排序"
                  onDragStart={(e) => {
                    drag.current = i;
                    e.dataTransfer.setData('text/plain', '');
                  }}
                  onDragEnd={() => {
                    drag.current = null;
                  }}
                >
                  ⠿
                </span>
                <input
                  aria-label={label + '名称 ' + (i + 1)}
                  maxLength={128}
                  value={row.name}
                  autoFocus={!row.name}
                  placeholder={'输入' + label + '名称'}
                  onChange={(e) => {
                    fail('');
                    update(rows.map((r) => (r === row ? { ...r, name: e.target.value } : r)));
                  }}
                />
                <button type="button" aria-label="上移" disabled={!i} onClick={() => move(i, i - 1)}>
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="下移"
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="ae-link ae-danger"
                  disabled={rows.length === 1}
                  onClick={() => {
                    fail('');
                    update(rows.filter((r) => r !== row));
                  }}
                >
                  删除
                </button>
              </div>
            ))}
          </div>
          {error && (
            <p className="ae-error" role="alert">
              {error}
            </p>
          )}
          <div className="ae-actions">
            <button
              type="button"
              className="ae-link"
              style={{ marginRight: 'auto' }}
              onClick={() => update([...rows, { id: crypto.randomUUID(), name: '' }])}
            >
              ＋ 新增{label}
            </button>
            <button type="button" onClick={close}>
              取消
            </button>
            <button className="gh-blue">保存</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
