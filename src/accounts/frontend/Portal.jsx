import React, { useEffect, useState } from 'react';
import { Form, Input } from './controls.jsx';
import { Login, ResetAfterBackup } from './Login.jsx';
import { ProjectSettings } from './ProjectSettings.jsx';
import { Audit } from './Audit.jsx';
import { Accounts } from './Accounts.jsx';
import { api, roles, setIdentity } from './api.mjs';
import { backup } from './vault.js';

import { createRoot } from 'react-dom/client';
import '../styles/portal.css';
function BackupReminder({ finish }) {
  const ref = React.useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="backup-reminder"
      aria-labelledby="reminder-title"
      ref={ref}
      onCancel={() => finish(false)}
    >
      <h2 id="reminder-title">下载账户备份？</h2>
      <p>忘记密码时，可用备份文件登录一次并设置新密码。请妥善保管文件。</p>
      <div className="actions">
        <button onClick={() => finish(false)}>稍后</button>
        <button className="primary" onClick={() => finish(true)}>
          立即备份
        </button>
      </div>
    </dialog>
  );
}
function App({ user, remind }) {
  const [reminder, showReminder] = useState(remind);
  const admin = user.role === 'admin';
  const [page, set] = useState(admin ? '用户管理' : '修改密码');
  const tabs = admin ? ['用户管理', '工程设置', '操作日志', '账户备份', '修改密码'] : ['修改密码'];
  useEffect(() => {
    const verify = async () => {
      try {
        if ((await api('me')).user?.id !== user.id) location.replace('/');
      } catch {}
    };
    const timer = setInterval(verify, 15000);
    window.addEventListener('focus', verify);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', verify);
    };
  }, []);
  return (
    <div className="shell management">
      {admin && reminder && (
        <BackupReminder
          finish={(open) => {
            showReminder(false);
            if (open) set('账户备份');
          }}
        />
      )}
      <aside>
        <strong>VTSuite</strong>
        <a href="/">返回工作台</a>
        {tabs.map((t) => (
          <button key={t} className={page === t ? 'selected' : ''} onClick={() => set(t)}>
            {t}
          </button>
        ))}
        <footer>
          {user.name} · {user.username}
          <p>{roles[user.role]}</p>
          <button
            onClick={async () => {
              await api('logout');
              sessionStorage.clear();
              location.replace('/');
            }}
          >
            退出登录
          </button>
        </footer>
      </aside>
      <section>
        {page === '账户备份' ? (
          <Form
            key="backup"
            className="box narrow"
            submit={async (b) => {
              backup(await api('issueBackup', { password: b.password }));
              set('用户管理');
            }}
          >
            <h2>账户备份</h2>
            <Input title="当前管理员密码" name="password" type="password" autoComplete="current-password" />
            <small>持有文件即可登录一次，请妥善保管。重新下载或修改密码后，之前的免口令文件失效。</small>
            <button className="primary">下载账户备份</button>
          </Form>
        ) : page === '修改密码' ? (
          <Form
            className="box narrow"
            submit={async (b) => {
              if (b.password !== b.repeat) throw Error('两次密码不一致');
              await api('password', b);
              sessionStorage.clear();
              location.replace('/');
            }}
          >
            <h2>修改密码</h2>
            <Input title="原密码" name="old" type="password" />
            <Input title="新密码" type="password" name="password" minLength={8} placeholder="至少 8 位" />
            <Input title="确认新密码" type="password" name="repeat" />
            <button className="primary">保存并重新登录</button>
          </Form>
        ) : page === '工程设置' ? (
          <ProjectSettings />
        ) : page === '操作日志' ? (
          <Audit />
        ) : (
          <Accounts />
        )}
      </section>
    </div>
  );
}
window.addEventListener('storage', (e) => {
  if (e.key === 'vt-login-change') location.reload();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
api('me').then(({ user, setup, recovery, remind }) => {
  setIdentity(user);
  createRoot(document.querySelector('#root')).render(
    recovery ? <ResetAfterBackup /> : user ? <App user={user} remind={remind} /> : <Login setup={setup} />,
  );
});
