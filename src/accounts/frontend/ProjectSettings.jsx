import React, { useEffect, useState } from 'react';
import { Form, Input } from './controls.jsx';
import { api } from './api.mjs';

export function ProjectSettings() {
  const [root, setRoot] = useState(null),
    [value, change] = useState(''),
    [note, notify] = useState('');
  useEffect(() => {
    api('projectRoot')
      .then((r) => {
        setRoot(r.root);
        change(r.root);
      })
      .catch((e) => notify(e.message));
  }, []);
  return (
    <Form
      className="box project-settings"
      submit={async () => {
        notify('');
        const saved = await api('saveRoot', { root: value, previous: root });
        setRoot(saved.root);
        change(saved.root);
        notify('工程根目录已保存');
      }}
    >
      <h2>工程设置</h2>
      <Input
        title="服务器工程根目录"
        name="root"
        maxLength={32767}
        value={value}
        disabled={root === null}
        placeholder="例如 D:\Test"
        onChange={(e) => {
          change(e.target.value);
          notify('');
        }}
      />
      <small>
        新建型号时，系统在此目录下按型号代号生成建议路径。保存时会创建缺失的目录，已有型号的主目录保持不变。
      </small>
      <div className="actions">
        <span role="status">{note}</span>
        <button className="primary" disabled={!value.trim() || value.trim() === root}>
          保存设置
        </button>
      </div>
    </Form>
  );
}
