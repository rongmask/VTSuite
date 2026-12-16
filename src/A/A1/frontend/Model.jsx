import React, { useState, useRef } from 'react';
import { recordKey } from '../../../interfaces/selection.mjs';
import { Title, Field } from '../../../common/components/forms.jsx';
import { dateTime } from '../../../common/date.mjs';

export function Model({ data, library, run, create, navigate, pickDirectory }) {
  const m = create ? null : data.model;
  const confirmation = useRef(null);
  function remove() {
    confirmation.current.close();
    run(async () => {
      await library.call('model_remove', { modelId: m.id });
      sessionStorage.removeItem(recordKey(m.id));
      if (sessionStorage.getItem('vt.model') === m.id) sessionStorage.removeItem('vt.model');
      library.patch({ activeTest: null });
      await library.refresh();
      if (library.getSnapshot().models.some((item) => item.id === m.id)) await library.refresh();
    });
  }
  const [form, set] = useState({
    name: m?.name || '',
    code: m?.code || '',
    subsystem: m?.profile?.subsystem || '控制分系统',
    owner: m?.profile?.owner || '',
    unit: m?.profile?.unit || '示例单位',
    rootPath: m?.rootPath || '',
    initializeGit: false,
  });
  const path = form.rootPath || data.root.replace(/[\\/]$/, '') + '\\' + form.code.trim();
  const input = (key, placeholder) => (
    <input
      required
      maxLength={128}
      value={form[key]}
      placeholder={placeholder}
      onChange={(e) => set({ ...form, [key]: e.target.value })}
    />
  );
  function save(e) {
    e.preventDefault();
    run(async () => {
      const result = await library.call('env.model', {
        ...form,
        modelId: m?.id,
        updatedAt: m?.updatedAt,
        rootPath: path,
      });
      await library.refresh();
      library.select(result.modelId);
      sessionStorage.setItem('vt.model', result.modelId);
      navigate('测试基本信息');
    }, '型号信息已保存');
  }
  return (
    <form onSubmit={save}>
      <Title name={create ? '新建型号' : '型号基本信息'}>
        {!create && !library.restricted && (
          <button type="button" onClick={() => navigate('新建型号')}>
            ＋ 新建型号
          </button>
        )}
      </Title>
      <div className="ae-card ae-form">
        <Field label="型号名称">{input('name', '填写型号名称')}</Field>
        <Field label="型号代号">{input('code', '例如 GJ-01')}</Field>
        <Field label="分系统名称">{input('subsystem')}</Field>
        <Field label="型号负责人">{input('owner', '填写负责人姓名')}</Field>
        <Field label="所属单位">{input('unit')}</Field>
        <Field label="创建人员" optional>
          <output>{create ? data.creator : m?.profile?.creator || '历史型号未登记'}</output>
        </Field>
        <Field label="型号主目录" wide>
          <div className="ae-row">
            <input
              required
              value={path}
              readOnly={!create || library.restricted}
              onChange={(e) => set({ ...form, rootPath: e.target.value })}
            />
            {create && !library.restricted && (
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    const dir = await pickDirectory();
                    if (dir) set({ ...form, rootPath: dir });
                  })
                }
              >
                选择目录
              </button>
            )}
          </div>
          {!library.restricted && (
            <small>
              {create
                ? '默认使用服务器工程根目录和型号代号，保存时创建缺失的目录。'
                : '修改代号会保留现有目录及资料引用。'}
            </small>
          )}
        </Field>
        {create && library.restricted ? null : create ? (
          <label className="ae-row">
            <input
              type="checkbox"
              checked={form.initializeGit}
              onChange={(e) => set({ ...form, initializeGit: e.target.checked })}
            />
            初始化本地 Git 仓库
          </label>
        ) : (
          <Field label="创建时间" optional>
            <output>{dateTime(m?.createdAt)}</output>
          </Field>
        )}
        <div className="ae-full ae-actions">
          {m && !library.restricted && (
            <>
              <button
                type="button"
                className="ae-danger"
                style={{ marginRight: 'auto' }}
                onClick={() => confirmation.current.showModal()}
              >
                删除型号
              </button>
              <dialog ref={confirmation} className="ae-options ae-card" aria-labelledby="ae-remove-title">
                <h3 id="ae-remove-title">
                  确认删除型号「{m.code} · {m.name}」？
                </h3>
                <p>仅删除型号配置及资料关联，不删除主目录和源文件。</p>
                {data.records.length > 0 && <p>{data.records.length} 条历史测试记录将归档。</p>}
                <div className="ae-actions">
                  <button type="button" autoFocus onClick={() => confirmation.current.close()}>
                    取消
                  </button>
                  <button type="button" className="ae-danger" onClick={remove}>
                    确认删除
                  </button>
                </div>
              </dialog>
            </>
          )}
          {create && m === null && data.model && (
            <button type="button" onClick={() => navigate('型号基本信息')}>
              取消
            </button>
          )}
          {(!library.restricted || create) && (
            <button className="gh-blue">{create ? '创建型号' : '保存型号'}</button>
          )}
        </div>
      </div>
    </form>
  );
}
