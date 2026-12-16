import React, { useState } from 'react';
import { currentRecord, selectRecord } from '../../../interfaces/selection.mjs';
import { Title, Field } from '../../../common/components/forms.jsx';
import { dateTime } from '../../../common/date.mjs';

export function Site({ data, library, run, navigate }) {
  const record = currentRecord(data.model);
  const [site, setSite] = useState(record?.location || '');
  function save(e) {
    e.preventDefault();
    run(async () => {
      const result = await library.call('env.b4', {
        modelId: data.model.id,
        recordId: record.id,
        updatedAt: record.updatedAt,
        location: site,
      });
      await library.refresh();
      selectRecord(library, data.model.id, result.record);
    }, '位置已同步到 A1 测试基本信息');
  }
  return (
    <>
      <Title name="环境状态">
        <button onClick={() => navigate('测试基本信息')}>返回测试基本信息</button>
      </Title>
      {record ? (
        <form onSubmit={save} className="ae-card ae-form">
          <div className="ae-full">
            <h3>
              {record.date}　{record.category}
            </h3>
            <small>本次测试 · {dateTime(record.createdAt)}</small>
          </div>
          <Field label="实际测试位置" wide>
            <input required value={site} onChange={(e) => setSite(e.target.value)} />
          </Field>
          <div className="ae-full ae-actions">
            <button className="gh-blue">保存并同步至 A1</button>
          </div>
        </form>
      ) : (
        <div className="ae-card">请先在 A1 保存一条测试记录。</div>
      )}
    </>
  );
}
