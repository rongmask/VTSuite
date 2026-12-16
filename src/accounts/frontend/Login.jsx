import React, { useState } from 'react';
import { Form, Input } from './controls.jsx';
import { api } from './api.mjs';
import { restore, readBackup } from './vault.js';

export function Login({ setup }) {
  const [recover, setRecover] = useState(false);
  const [legacy, setLegacy] = useState(false);
  if (recover)
    return (
      <main className="login">
        <Form
          className="box"
          submit={async (b) => {
            let file;
            try {
              file = await readBackup(b.file);
            } catch {
              throw Error('请选择有效的账户备份文件');
            }
            if (file.version === 2) await api('backupLogin', { key: file.key });
            else {
              if (!b.pass) {
                setLegacy(true);
                throw Error('旧版备份需要原口令');
              }
              await api('login', await restore(b.file, b.pass));
            }
            sessionStorage.clear();
            location.replace('/');
          }}
        >
          <strong>VTSuite</strong>
          <h1>使用账户备份登录</h1>
          <Input
            type="file"
            title="备份文件"
            name="file"
            accept=".vtbackup"
            onChange={async (e) => {
              const input = e.target,
                f = input.files[0];
              setLegacy(false);
              try {
                const data = await readBackup(f);
                if (input.files[0] === f) setLegacy(data.version === 1);
              } catch {}
            }}
          />
          {legacy && <Input type="password" title="旧版备份口令" name="pass" />}
          <button className="primary">登录</button>
          <button type="button" onClick={() => setRecover(false)}>
            返回
          </button>
        </Form>
      </main>
    );
  return (
    <main className="login">
      <Form
        className="box"
        submit={async (b) => {
          if (setup && b.password !== b.repeat) throw Error('两次密码不一致');
          await api(setup ? 'setup' : 'login', b);
          sessionStorage.clear();
          location.replace('/');
        }}
      >
        <strong>VTSuite</strong>
        <h1>{setup ? '创建本地管理员' : '本地账户登录'}</h1>
        {setup && (
          <Input
            title="初始化码"
            name="code"
            type="password"
            placeholder="见 .runtime/dsh-home/vtsuite-local/setup.txt"
          />
        )}
        <Input title="账号" name="username" autoComplete="username" maxLength={40} />
        {setup && <Input title="姓名" name="name" />}
        <Input
          title="密码"
          type="password"
          name="password"
          minLength={8}
          placeholder={setup ? '至少 8 位' : ''}
          autoComplete={setup ? 'new-password' : 'current-password'}
        />
        {setup && <Input title="确认密码" name="repeat" type="password" autoComplete="new-password" />}
        <button className="primary">{setup ? '创建并登录' : '登录'}</button>
        {!setup && (
          <button type="button" onClick={() => setRecover(true)}>
            使用账户备份登录
          </button>
        )}
      </Form>
    </main>
  );
}
export function ResetAfterBackup() {
  return (
    <main className="login">
      <Form
        className="box"
        submit={async (b) => {
          if (b.password !== b.repeat) throw Error('两次密码不一致');
          await api('password', { password: b.password });
          location.replace('/');
        }}
      >
        <strong>VTSuite</strong>
        <h1>设置新密码</h1>
        <small>备份文件已使用。请在 10 分钟内设置新密码。</small>
        <Input
          title="新密码"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          placeholder="至少 8 位"
        />
        <Input title="确认新密码" name="repeat" type="password" autoComplete="new-password" minLength={8} />
        <button className="primary">保存并进入工作台</button>
        <button
          type="button"
          onClick={async () => {
            await api('logout');
            location.replace('/');
          }}
        >
          退出登录
        </button>
      </Form>
    </main>
  );
}
