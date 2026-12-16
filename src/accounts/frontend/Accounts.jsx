import React, { useEffect, useState } from 'react';
import { Form, Input } from './controls.jsx';
import { api, roles, identity } from './api.mjs';
import { loginName, nameKey } from '../shared/names.mjs';

export function Accounts() {
  const [bulk, batch] = useState(false),
    [created, result] = useState(null),
    [note, notify] = useState('');
  const [data, set] = useState({ users: [] }),
    [draft, edit] = useState(null);
  const load = () => api('users').then(set);
  useEffect(() => {
    load().catch((e) => notify(e.message));
  }, []);
  const admin = draft?.role === 'admin';
  const needsPassword = admin && !data.users.some((u) => u.id === draft.id && u.role === 'admin');
  if (created)
    return (
      <div className="box">
        <h2>已创建 {created.length} 个账号</h2>
        <table>
          <thead>
            <tr>
              <th>姓名</th>
              <th>账号</th>
              <th>所属单位</th>
              <th>角色</th>
            </tr>
          </thead>
          <tbody>
            {created.map((r) => (
              <tr key={r.username}>
                <td>{r.name}</td>
                <td>{r.username}</td>
                <td>示例单位</td>
                <td>测试人员</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="primary" onClick={() => result(null)}>
          完成
        </button>
      </div>
    );
  if (bulk)
    return (
      <Form
        className="box narrow"
        submit={async (b) => {
          const r = await api('bulk', b);
          result(r.created);
          batch(false);
          await load();
        }}
      >
        <h2>批量创建用户</h2>
        <label>
          姓名
          <textarea required name="names" rows={5} maxLength={5000} placeholder="例如：张三，李四，王五" />
        </label>
        <div className="actions">
          <button type="button" onClick={() => batch(false)}>
            取消
          </button>
          <button className="primary">批量创建</button>
        </div>
      </Form>
    );
  if (draft?.activate)
    return (
      <Form
        className="box narrow"
        submit={async (b) => {
          if (b.password !== b.repeat) throw Error('两次密码不一致');
          await api('activateAdmin', { id: draft.id, password: b.password });
          await load();
          edit(null);
          notify('admin 已启用');
        }}
      >
        <h2>启用管理员 admin</h2>
        <Input
          title="管理员密码"
          type="password"
          name="password"
          minLength={8}
          placeholder="至少 8 位"
          autoComplete="new-password"
        />
        <Input title="确认密码" type="password" name="repeat" minLength={8} autoComplete="new-password" />
        <div className="actions">
          <button type="button" onClick={() => edit(null)}>
            取消
          </button>
          <button className="primary">设置密码并启用</button>
        </div>
      </Form>
    );
  if (draft)
    return (
      <Form
        className="box narrow"
        submit={async (b) => {
          if (admin && b.password !== b.repeat) throw Error('两次密码不一致');
          await api('save', { ...b, id: draft.id, disabled: !!b.disabled });
          await load();
          edit(null);
        }}
      >
        <h2>{draft.id ? '编辑用户' : '新增用户'}</h2>
        <Input
          title="姓名"
          name="name"
          maxLength={32}
          value={draft.name || ''}
          onChange={(e) => edit({ ...draft, name: e.target.value })}
        />
        <Input
          title="账号"
          name="username"
          readOnly
          placeholder="根据姓名生成"
          value={
            draft.id
              ? draft.username
              : loginName(draft.name || '', new Set(data.users.map((u) => nameKey(u.username))))
          }
        />
        <Input title="所属单位" name="unit" required={false} defaultValue={draft.unit || '示例单位'} />
        <label>
          角色
          <select
            name="role"
            value={draft.role || 'tester'}
            onChange={(e) => edit({ ...draft, role: e.target.value })}
          >
            <option value="admin">管理员</option>
            <option value="viewer">只读人员</option>
            <option value="tester">测试人员</option>
          </select>
        </label>
        <Input
          title={needsPassword ? '管理员密码' : draft.id ? '重置密码' : '初始密码'}
          type="password"
          name="password"
          required={needsPassword}
          minLength={8}
          autoComplete="new-password"
          placeholder={
            needsPassword ? '至少 8 位，不能使用默认密码' : draft.id ? '留空不修改' : '留空使用默认密码'
          }
        />
        {admin && (
          <Input
            title="确认密码"
            type="password"
            name="repeat"
            required={needsPassword}
            autoComplete="new-password"
          />
        )}
        {draft.id && (
          <label>
            <input name="disabled" type="checkbox" defaultChecked={!!draft.disabled} /> 禁用账号
          </label>
        )}
        <div className="actions">
          <button type="button" onClick={() => edit(null)}>
            取消
          </button>
          <button className="primary">保存</button>
        </div>
      </Form>
    );
  return (
    <div className="box">
      <div className="actions">
        <h2>用户管理</h2>
        <button style={{ marginLeft: 'auto' }} onClick={() => batch(true)}>
          批量创建用户
        </button>
        <button className="primary" onClick={() => edit({})}>
          ＋ 新增用户
        </button>
      </div>
      {note && <p role="status">{note}</p>}
      <table>
        <thead>
          <tr>
            {['账号', '姓名', '所属单位', '角色', '状态', '操作'].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.users.map((u) => (
            <tr key={u.id}>
              <td>{u.username}</td>
              <td>{u.name}</td>
              <td>{u.unit}</td>
              <td>{roles[u.role]}</td>
              <td>
                {u.disabled ? (u.role === 'admin' && u.username === 'admin' ? '待启用' : '已禁用') : '正常'}
              </td>
              <td>
                {identity.native &&
                  u.role === 'admin' &&
                  u.id !== identity.id &&
                  u.username === 'admin' &&
                  (u.disabled ? (
                    <button onClick={() => edit({ ...u, activate: true })}>设置密码并启用</button>
                  ) : (
                    <button
                      className="red"
                      onClick={async () => {
                        if (!confirm('停用 admin 并退出该账号的所有会话？')) return;
                        try {
                          await api('disableAdmin', { id: u.id });
                          await load();
                          notify('admin 已停用');
                        } catch (e) {
                          notify(e.message);
                        }
                      }}
                    >
                      停用
                    </button>
                  ))}
                {(u.role !== 'admin' ||
                  (identity.native && u.username !== 'admin' && u.id !== identity.id)) && (
                  <>
                    <button onClick={() => edit(u)}>编辑</button>{' '}
                    {u.role !== 'admin' && (
                      <button
                        onClick={async () => {
                          if (!confirm('将 ' + u.username + ' 的密码恢复为默认密码并退出其所有会话？'))
                            return;
                          try {
                            await api('reset', { id: u.id });
                            notify(u.username + ' 的密码已重置');
                          } catch (e) {
                            notify(e.message);
                          }
                        }}
                      >
                        重置密码
                      </button>
                    )}{' '}
                    <button
                      className="red"
                      onClick={async () => {
                        if (confirm('删除账号 ' + u.username + '？共享业务数据将保留。')) {
                          await api('delete', { id: u.id });
                          await load();
                        }
                      }}
                    >
                      删除
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
