import React, { useEffect, useState, useRef } from 'react';
import { Model } from '../A/A1/frontend/Model.jsx';
import { Tests } from '../A/A1/frontend/Tests.jsx';
import { Site } from '../B/B4/frontend/Site.jsx';
import { Network } from '../A/A2/frontend/Network.jsx';

export function Environment(props) {
  const { model, library, state } = props;
  const [data, setData] = useState(null);
  const [notice, message] = useState('');
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const page = state.envPage || '测试基本信息';
  const load = async () => setData(await library.call('env.read', model ? { modelId: model.id } : {}));
  async function run(action, success) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    fail('');
    message('');
    try {
      await action();
      if (success) {
        await load();
        message(success);
      }
    } catch (e) {
      fail(e.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    run(load);
  }, []);
  useEffect(() => {
    fail('');
    message('');
  }, [page]);
  const navigate = (envPage, previewSection = 1) => {
    sessionStorage.setItem('vtsuite:preview-section', String(previewSection));
    library.patch({ envPage, previewSection });
  };
  const common = { ...props, data, run, navigate };
  const create = !model || page === '新建型号';
  return (
    <div className="gh-scroll ae">
      {error && (
        <div role="alert" className="ae-error ae-note">
          {error} <button onClick={() => run(load)}>重新读取</button>
        </div>
      )}
      {notice && (
        <div className="ae-note" role="status">
          {notice}
        </div>
      )}
      {!data ? (
        !error && '正在读取测试环境…'
      ) : (
        <fieldset disabled={busy || (library.restricted && page === '型号基本信息' && !create)}>
          {create || page === '型号基本信息' ? (
            <Model key={page} {...common} create={create} />
          ) : page === '测试基本信息' ? (
            <Tests {...common} setData={setData} />
          ) : page === '环境状态' ? (
            <Site {...common} />
          ) : (
            <Network {...common} page={page} />
          )}
        </fieldset>
      )}
    </div>
  );
}

export { currentRecord } from '../interfaces/selection.mjs';
